import Vibrant from "node-vibrant";

export type AvatarTheme = {
  primary: string;
  dark: string;
  light: string;
  glow: string;
  background: string;
  text: "#000000" | "#ffffff";
};

const DEFAULT_THEME: AvatarTheme = {
  primary: "#c9f34e",
  dark: "#769522",
  light: "#d8f889",
  glow: "rgba(201,243,78,.42)",
  background: "#111608",
  text: "#000000",
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function hexToRgb(hex: string) {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0")).join("");
}

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let h = 0, s = 0, l = (max + min) / 2;
  if (delta) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60; if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToRgb(h: number, s: number, l: number) {
  s /= 100; l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function luminance(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
  return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b);
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + .05) / (low + .05);
}

function normalizedAccent(hex: string) {
  const { h, s, l } = rgbToHsl(...Object.values(hexToRgb(hex)) as [number, number, number]);
  const safeS = clamp(s, 48, 72);
  const safeL = clamp(l, 43, 58);
  return rgbToHex(...Object.values(hslToRgb(h, safeS, safeL)) as [number, number, number]);
}

function deriveTheme(accent: string): AvatarTheme {
  const { h, s } = rgbToHsl(...Object.values(hexToRgb(accent)) as [number, number, number]);
  const primary = normalizedAccent(accent);
  const dark = rgbToHex(...Object.values(hslToRgb(h, clamp(s, 48, 72), 30)) as [number, number, number]);
  const light = rgbToHex(...Object.values(hslToRgb(h, clamp(s - 8, 40, 64), 68)) as [number, number, number]);
  const background = rgbToHex(...Object.values(hslToRgb(h, clamp(s * .45, 22, 40), 7)) as [number, number, number]);
  const text = contrast(primary, "#000000") >= contrast(primary, "#ffffff") ? "#000000" : "#ffffff";
  return { primary, dark, light, glow: "rgba(" + Object.values(hexToRgb(primary)).join(",") + ",.38)", background, text };
}

function fallbackSaturatedCluster(source: string | Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    const objectUrl = typeof source !== "string" ? URL.createObjectURL(source) : "";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 48; canvas.height = 48;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) { resolve(null); return; }
        context.drawImage(image, 0, 0, 48, 48);
        const pixels = context.getImageData(0, 0, 48, 48).data;
        const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0, count: 0 }));
        for (let i = 0; i < pixels.length; i += 4) {
          const alpha = pixels[i + 3]; if (alpha < 160) continue;
          const rgb = { r: pixels[i], g: pixels[i + 1], b: pixels[i + 2] };
          const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
          if (hsl.s < 18 || hsl.l < 9 || hsl.l > 94) continue;
          const bin = bins[Math.floor(hsl.h / 15) % 24];
          const weight = hsl.s * (1 - Math.abs(hsl.l - 52) / 100);
          bin.weight += weight; bin.r += rgb.r * weight; bin.g += rgb.g * weight; bin.b += rgb.b * weight; bin.count++;
        }
        const best = bins.sort((a, b) => b.weight - a.weight)[0];
        resolve(best?.weight ? rgbToHex(best.r / best.weight, best.g / best.weight, best.b / best.weight) : null);
      } catch { resolve(null); }
      finally { if (objectUrl) URL.revokeObjectURL(objectUrl); }
    };
    image.onerror = () => { if (objectUrl) URL.revokeObjectURL(objectUrl); resolve(null); };
    image.src = objectUrl || source as string;
  });
}

export async function extractAvatarTheme(source: string | Blob): Promise<AvatarTheme> {
  try {
    const palette = await Vibrant.from(source as string).getPalette();
    const swatches = [palette.Vibrant, palette.DarkVibrant, palette.LightVibrant, palette.Muted, palette.DarkMuted, palette.LightMuted].filter(Boolean);
    const pick = swatches
      .filter((swatch) => {
        const hsl = swatch!.getHsl();
        return hsl[1] >= .22 && hsl[2] >= .12 && hsl[2] <= .88;
      })
      .sort((a, b) => (b!.getHsl()[1] * (1 - Math.abs(b!.getHsl()[2] - .52))) - (a!.getHsl()[1] * (1 - Math.abs(a!.getHsl()[2] - .52))))[0];
    if (pick) return deriveTheme(pick.hex);
  } catch { /* CORS, unsupported format, or a grayscale palette: try pixel sampling. */ }
  const fallback = await fallbackSaturatedCluster(source);
  return fallback ? deriveTheme(fallback) : DEFAULT_THEME;
}

export function cssThemeVariables(theme?: AvatarTheme | null) {
  const colors = theme || DEFAULT_THEME;
  return {
    "--theme-primary": colors.primary,
    "--theme-dark": colors.dark,
    "--theme-light": colors.light,
    "--theme-glow": colors.glow,
    "--theme-background": colors.background,
    "--theme-text": colors.text,
  } as React.CSSProperties;
}

export function isValidAvatarTheme(value: unknown): value is AvatarTheme {
  if (!value || typeof value !== "object") return false;
  const theme = value as AvatarTheme;
  return ["primary", "dark", "light", "glow", "background", "text"].every((key) => typeof theme[key as keyof AvatarTheme] === "string");
}
