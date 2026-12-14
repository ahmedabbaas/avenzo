import { NextResponse } from "next/server";
import { logServerError } from "../../../../lib/observability/server";
import {
  isValidAvatar,
  isValidDisplayName,
  isValidEmail,
  isValidPassword,
  passwordValidationError,
  isValidUsername,
  normalizeEmail,
} from "../../../../features/auth/validation";
import {
  consumeRateLimit,
  rateLimitResponse,
} from "../../../../lib/security/rate-limit";
import { createClient } from "../../../../lib/supabase/server";
import { verifyTurnstile } from "../../../../lib/turnstile";

export const dynamic = "force-dynamic";


function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function usernameTaken() {
  return json(
    {
      error: "This username is already taken. Please choose another one.",
      field: "username",
    },
    409
  );
}

function extensionFor(file: File) {
  const byName = file.name
    .split(".")
    .pop()
    ?.toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  if (byName) return byName.slice(0, 8);
  if (file.type === "image/png") return "png";
  if (file.type === "image/webp") return "webp";
  return "jpg";
}

export async function POST(request: Request) {
  try {
    let form: FormData;

    try {
      form = await request.formData();
    } catch {
      return json(
        { error: "Invalid signup request.", field: "form" },
        400
      );
    }

    const fullName = String(form.get("fullName") || "").trim();
    const username = String(form.get("username") || "")
      .trim()
      .toLowerCase()
      .replace(/^@+/, "");
    const email = normalizeEmail(String(form.get("email") || ""));
    const password = String(form.get("password") || "");
    const confirmPassword = String(form.get("confirmPassword") || "");
    const turnstileToken = String(form.get("turnstileToken") || "");

    const avatarEntry = form.get("avatar");
    const avatar =
      avatarEntry instanceof File && avatarEntry.size > 0
        ? avatarEntry
        : null;

    if (!isValidDisplayName(fullName)) {
      return json({ error: "Enter your full name.", field: "fullName" }, 400);
    }

    if (!isValidUsername(username)) {
      return json(
        {
          error:
            "Use 3-30 letters, numbers, underscores or periods.",
          field: "username",
        },
        400
      );
    }

    if (!isValidEmail(email)) {
      return json({ error: "Enter a valid email address.", field: "email" }, 400);
    }

    if (!isValidPassword(password)) {
      return json(
        { error: passwordValidationError(password), field: "password" },
        400
      );
    }

    if (password !== confirmPassword) {
      return json({ error: "Passwords do not match.", field: "confirmPassword" }, 400);
    }

    if (!isValidAvatar(avatar)) {
      return json(
        {
          error:
            "Profile picture must be an image no larger than 5 MB.",
          field: "avatar",
        },
        400
      );
    }

    const supabase = await createClient();

    const rate = await consumeRateLimit({
      supabase,
      request,
      scope: "signup",
      subject: email,
      limit: 5,
      windowSeconds: 30 * 60,
    });

    if (!rate.allowed) {
      return rateLimitResponse(rate.retryAfter);
    }

    const verified = await verifyTurnstile(
      request,
      turnstileToken,
      "signup"
    );

    if (!verified) {
      return json(
        { error: "Verification failed. Please try again." },
        403
      );
    }

    const { data: available, error: availabilityError } =
      await supabase.rpc("is_username_available", {
        candidate: username,
      });

    if (availabilityError) throw availabilityError;

    if (!available) return usernameTaken();

    const origin = new URL(request.url).origin;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: origin + "/auth/confirm?next=/home",
        data: {
          username,
          display_name: fullName,
        },
      },
    });

    if (error) {
      const message = error.message.toLowerCase();

      if (error.message.includes("USERNAME_TAKEN")) return usernameTaken();

      if (
        error.code === "user_already_exists" ||
        error.code === "email_exists" ||
        message.includes("already registered") ||
        message.includes("already exists")
      ) {
        return json(
          { error: "An account with this email already exists.", field: "email" },
          409
        );
      }

      // The auth trigger is authoritative. If two signups race, Supabase
      // Auth may conceal the losing transaction's uniqueness error.
      if (
        error.code === "unexpected_failure" ||
        (error.status ?? 0) >= 500 ||
        message.includes("duplicate")
      ) {
        const latest = await supabase.rpc("is_username_available", {
          candidate: username,
        });
        if (!latest.error && latest.data === false) return usernameTaken();
      }

      return json({ error: "Unable to create account.", field: "form" }, 400);
    }

    if (
      data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return json(
        {
          error: "An account with this email already exists.",
          field: "email",
        },
        409
      );
    }

    let avatarWarning = "";

    if (avatar && data.user && data.session) {
      try {
        const path =
          data.user.id +
          "/avatars/" +
          crypto.randomUUID() +
          "." +
          extensionFor(avatar);

        const bytes = new Uint8Array(await avatar.arrayBuffer());

        const { error: uploadError } = await supabase.storage
          .from("media")
          .upload(path, bytes, {
            contentType: avatar.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const publicUrl = supabase.storage
          .from("media")
          .getPublicUrl(path).data.publicUrl;

        const { error: profileError } = await supabase
          .from("profiles")
          .update({ avatar_url: publicUrl })
          .eq("id", data.user.id);

        if (profileError) throw profileError;
      } catch {
        avatarWarning =
          "Account created. You can add your profile picture after verification.";
      }
    } else if (avatar) {
      avatarWarning =
        "Account created. Add your profile picture after email verification.";
    }

    return json({
      ok: true,
      requiresVerification: !data.session,
      avatarWarning,
    });
  } catch (error) {
    logServerError({ request, route: "auth.signup", error });
    return json(
      { error: "Account services are temporarily unavailable." },
      503
    );
  }
}
