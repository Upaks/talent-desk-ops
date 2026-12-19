import { useEffect, useState, type CSSProperties } from "react";
import type { FormSettings } from "./form-types";

/** How a form looks to the people filling it in. Used by the builder canvas and the preview so they always agree. */

export const PRESETS: { value: NonNullable<FormSettings["themePreset"]>; name: string; hint: string }[] = [
  { value: "default", name: "Classic", hint: "A white sheet on a soft backdrop" },
  { value: "minimal", name: "Minimal", hint: "No frame, just the questions" },
  { value: "professional", name: "Business", hint: "Cool grey, tighter spacing" },
  { value: "warm", name: "Warm", hint: "Cream paper, a friendlier tone" },
];
export const FONTS: { value: NonNullable<FormSettings["fontFamily"]>; name: string; css: string }[] = [
  { value: "system", name: "Standard", css: "'Geist Sans', ui-sans-serif, system-ui, sans-serif" },
  { value: "sans", name: "Sans", css: "ui-sans-serif, 'Helvetica Neue', Arial, sans-serif" },
  { value: "serif", name: "Serif", css: "Georgia, Cambria, 'Times New Roman', serif" },
  { value: "mono", name: "Mono", css: "'Geist Mono', ui-monospace, Menlo, monospace" },
];
export const RADII: { value: NonNullable<FormSettings["borderRadius"]>; name: string; px: number }[] = [
  { value: "sharp", name: "Square", px: 0 },
  { value: "default", name: "Soft", px: 6 },
  { value: "rounded", name: "Round", px: 14 },
];
export const ACCENTS = ["#1e4d3b", "#2f5fd0", "#7a3fb0", "#c8442b", "#b7791f", "#16140f"];
export const DEFAULT_ACCENT = "#1e4d3b";

const LIGHT = {
  default: { page: "#ece9e1", card: "#ffffff", ink: "#16140f", muted: "#6b665b", line: "#d9d5c9" },
  minimal: { page: "#ffffff", card: "#ffffff", ink: "#16140f", muted: "#6b665b", line: "#e3e1db" },
  professional: { page: "#e8edf1", card: "#ffffff", ink: "#14202b", muted: "#5a6773", line: "#cbd4dc" },
  warm: { page: "#f2e7d6", card: "#fffaf1", ink: "#3a2a1a", muted: "#7d6a55", line: "#e2d2b8" },
} as const;
const DARK = { page: "#12110d", card: "#1c1b16", ink: "#f1ede2", muted: "#a39e90", line: "#37352c" };

const isHex = (v?: string) => !!v && /^#[0-9a-fA-F]{6}$/.test(v);
/** #abc becomes #aabbcc; anything that is not a plain hex colour is dropped. */
const fullHex = (v?: string) => (v && /^#[0-9a-fA-F]{3}$/.test(v) ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v);
/** Black or white text, whichever reads better on the accent colour. */
function onAccent(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#16140f" : "#ffffff";
}

export function usePrefersDark() {
  const [dark, setDark] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const m = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!m) return;
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark;
}

export interface FormTheme { style: CSSProperties; dark: boolean; preset: NonNullable<FormSettings["themePreset"]> }

/** CSS variables for one form's look. Everything inside the form reads these, never the app's own colours. */
export function useFormTheme(s: FormSettings | undefined): FormTheme {
  const prefersDark = usePrefersDark();
  const preset = s?.themePreset ?? "default";
  const dark = s?.colorMode === "dark" || (s?.colorMode === "system" && prefersDark);
  const c = dark ? DARK : LIGHT[preset];
  const wanted = fullHex(s?.accentColor);
  const accent = isHex(wanted) ? wanted! : DEFAULT_ACCENT;
  const accentOn = onAccent(accent);
  // on a dark page a very dark accent would vanish; lift it to the ink colour
  const accentUse = dark && onAccent(accent) === "#ffffff" && parseInt(accent.slice(1), 16) < 0x404040 ? c.ink : accent;
  const font = (FONTS.find((f) => f.value === (s?.fontFamily ?? "system")) ?? FONTS[0]).css;
  const radius = (RADII.find((r) => r.value === (s?.borderRadius ?? "default")) ?? RADII[1]).px;
  return {
    dark, preset,
    style: {
      "--f-page": c.page, "--f-card": c.card, "--f-ink": c.ink, "--f-muted": c.muted, "--f-line": c.line,
      "--f-accent": accentUse, "--f-accent-on": accentUse === accent ? accentOn : onAccent(accentUse),
      "--f-radius": `${radius}px`, "--f-radius-lg": `${Math.round(radius * 1.4)}px`, fontFamily: font,
      color: c.ink,
    } as CSSProperties,
  };
}
