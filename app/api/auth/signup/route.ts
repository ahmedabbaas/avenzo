import { NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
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
import { SUPABASE_URL } from "../../../../lib/supabase/config";
import { verifyTurnstile } from "../../../../lib/turnstile";

export const dynamic = "force-dynamic";


function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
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
    const phone = String(form.get("phone") || "").trim();

    if (phone.length > 24 || (phone && !/^\+?[0-9().\s-]{7,24}$/.test(phone))) {
      return json({ error: "Enter a valid phone number or leave it blank.", field: "phone" }, 400);
    }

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

    if (!available) {
      return json(
        {
          error:
            "This username is already taken. Please choose another one.",
          field: "username",
        },
        409
      );
    }

    const origin = new URL(request.url).origin;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: origin + "/auth/confirm?next=/home",
        data: {
          username,
          display_name: fullName,
          phone: phone || null,
        },
      },
    });

    if (error) {
      const message = error.message.toLowerCase();

      if (
        error.message.includes("USERNAME_TAKEN") ||
        message.includes("duplicate")
      ) {
        return json(
          {
            error:
              "This username is already taken. Please choose another one.",
            field: "username",
          },
          409
        );
      }

      if (
        message.includes("already registered") ||
        message.includes("already exists")
      ) {
        return json(
          { error: "An account with this email already exists.", field: "email" },
          409
        );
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

    if (avatar && data.user) {
      try {
        const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!serviceKey) throw new Error("Secure avatar storage is not configured.");

        const admin = createSupabaseAdmin(SUPABASE_URL, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const path =
          data.user.id +
          "/avatars/" +
          crypto.randomUUID() +
          "." +
          extensionFor(avatar);
        const bytes = new Uint8Array(await avatar.arrayBuffer());
        const { error: uploadError } = await admin.storage
          .from("media")
          .upload(path, bytes, {
            contentType: avatar.type,
            upsert: false,
          });
        if (uploadError) throw uploadError;

        const publicUrl = admin.storage.from("media").getPublicUrl(path).data.publicUrl;
        const { error: profileError } = await admin
          .from("profiles")
          .update({ avatar_url: publicUrl })
          .eq("id", data.user.id);
        if (profileError) throw profileError;
      } catch {
        avatarWarning =
          "Your account is created, but the profile photo could not be saved. You can add it after verifying your email.";
      }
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
