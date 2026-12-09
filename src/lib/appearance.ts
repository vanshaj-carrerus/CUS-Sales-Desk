/**
 * Per-user look and feel. Pure data and maths, shared by the settings page, the provider that applies it
 * to the document, and the server that validates and stores it.
 */

export type ThemeMode = "dark" | "light";

/** The colours a person can change. Page background is handled by the Background settings. */
export const COLOR_KEYS = ["accent", "accentInk", "surface", "sidebar", "line", "ink", "heading"] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export type ModeColors = Partial<Record<ColorKey, string>>;

export const BACKGROUND_TYPES = ["default", "color", "image"] as const;
export type BackgroundType = (typeof BACKGROUND_TYPES)[number];

/** Every field is always present, so switching type and back keeps the earlier choices. */
export interface BackgroundSettings {
  type: BackgroundType;
  /** Used when `type` is "color". */
  color: string;
  /** Used when `type` is "image": one of the person's own uploads. */
  imageId: string | null;
  /** Darkening (or lightening, in the light theme) over the image, percent. */
  dim: number;
  /** Blur over the image, pixels. */
  blur: number;
}

export interface UserSettings {
  mode: ThemeMode;
  /** Colour overrides are kept per theme, since a good dark palette is a poor light one. */
  colors: Record<ThemeMode, ModeColors>;
  background: BackgroundSettings;
  /** How opaque cards are, percent. Below 100 the background shows through. */
  cardOpacity: number;
  /** Blur of whatever shows through see-through cards, pixels. Only visible when card opacity is below 100. */
  cardBlur: number;
  /** The sidebar (and the mobile top and bottom bars): how opaque, percent. */
  sidebarOpacity: number;
  /** Blur of what shows through a see-through sidebar, pixels. */
  sidebarBlur: number;
}

export const LIMITS = {
  dim: { min: 0, max: 80 },
  blur: { min: 0, max: 20 },
  cardOpacity: { min: 0, max: 100 },
  cardBlur: { min: 0, max: 20 },
  sidebarOpacity: { min: 0, max: 100 },
  sidebarBlur: { min: 0, max: 20 },
  /** Uploaded images per person, and the largest stored file. */
  maxImages: 6,
  maxImageBytes: 2 * 1024 * 1024,
} as const;

export const DEFAULT_SETTINGS: UserSettings = {
  mode: "dark",
  colors: { dark: {}, light: {} },
  background: { type: "default", color: "#0f172a", imageId: null, dim: 30, blur: 0 },
  cardOpacity: 100,
  cardBlur: 4,
  // The look the sidebar had before it became adjustable.
  sidebarOpacity: 80,
  sidebarBlur: 8,
};

/** Shown by the colour pickers until someone picks their own (mirrors the tokens in globals.css). */
export const DEFAULT_COLORS: Record<ThemeMode, Record<ColorKey, string>> = {
  dark: { accent: "#6366f1", accentInk: "#ffffff", surface: "#131c33", sidebar: "#131c33", line: "#2b354d", ink: "#e8edf7", heading: "#e8edf7" },
  light: { accent: "#4f46e5", accentInk: "#ffffff", surface: "#ffffff", sidebar: "#ffffff", line: "#dfe3ea", ink: "#0f172a", heading: "#0f172a" },
};

export const DEFAULT_CANVAS: Record<ThemeMode, string> = { dark: "#0f172a", light: "#f4f6fb" };

export const COLOR_FIELDS: ReadonlyArray<{ key: ColorKey; label: string; hint: string }> = [
  { key: "accent", label: "Buttons & highlights", hint: "Primary buttons, links, focus rings and icons" },
  { key: "accentInk", label: "Button text", hint: "Text on primary buttons" },
  { key: "surface", label: "Cards & panels", hint: "Cards, the sidebar and drawers" },
  { key: "sidebar", label: "Sidebar & menus", hint: "Sidebar and mobile bars. Follows Cards & panels until you pick one" },
  { key: "line", label: "Borders", hint: "Lines around cards and between rows" },
  { key: "ink", label: "Text", hint: "Body text (secondary text is derived from it)" },
  { key: "heading", label: "Headings", hint: "Page and card titles" },
];

/** An uploaded image as listed to its owner (the bytes come from `backgroundImageUrl`). */
export interface BackgroundInfo {
  id: string;
  name: string;
  size: number;
  createdAt: string;
}

export const HEX = /^#[0-9a-fA-F]{6}$/;

/** Every CSS variable this module may set, so stale ones can be removed when a setting is cleared. */
export const APPEARANCE_VARS = [
  "--accent", "--accent-strong", "--accent-ink", "--surface", "--elevated", "--line", "--line-strong",
  "--ink", "--ink-muted", "--ink-faint", "--heading", "--canvas", "--sidebar", "--sidebar-bg", "--sidebar-blur",
  "--bg-image", "--bg-dim", "--bg-dim-rgb", "--bg-blur", "--card-bg", "--card-blur",
] as const;

export const backgroundImageUrl = (id: string) => `/api/settings/backgrounds/${id}`;

export interface AppearanceVars {
  vars: Record<string, string>;
  /** "custom" hides the built-in decorative glow (and the default image) behind a chosen background. */
  bg: "default" | "custom";
}

/** CSS variables for the given settings in the given mode. Anything not returned falls back to the stylesheet. */
export function appearanceVars(settings: UserSettings, mode: ThemeMode = settings.mode): AppearanceVars {
  const vars: Record<string, string> = {};
  const c = settings.colors[mode];

  if (c.accent) {
    vars["--accent"] = c.accent;
    vars["--accent-strong"] = c.accent;
  }
  if (c.accentInk) vars["--accent-ink"] = c.accentInk;
  if (c.surface) {
    vars["--surface"] = c.surface;
    vars["--elevated"] = c.surface;
  }
  if (c.sidebar) vars["--sidebar"] = c.sidebar;
  if (c.line) {
    vars["--line"] = c.line;
    vars["--line-strong"] = c.line;
  }
  if (c.ink) {
    vars["--ink"] = c.ink;
    // Derived, so a custom text colour never leaves the secondary text in the old palette.
    vars["--ink-muted"] = `color-mix(in srgb, ${c.ink} 72%, transparent)`;
    vars["--ink-faint"] = `color-mix(in srgb, ${c.ink} 50%, transparent)`;
  }
  if (c.heading) vars["--heading"] = c.heading;

  const bg = settings.background;
  let custom = false;
  if (bg.type === "color") {
    custom = true;
    vars["--canvas"] = bg.color;
    vars["--bg-image"] = "none";
    vars["--bg-dim"] = "0";
  } else if (bg.type === "image" && bg.imageId) {
    custom = true;
    vars["--bg-image"] = `url("${backgroundImageUrl(bg.imageId)}")`;
    vars["--bg-dim"] = String(bg.dim / 100);
    vars["--bg-blur"] = `${bg.blur}px`;
  }
  if (custom) vars["--bg-dim-rgb"] = mode === "dark" ? "0 0 0" : "255 255 255";

  if (settings.cardOpacity < 100) {
    vars["--card-bg"] = `color-mix(in srgb, var(--surface) ${settings.cardOpacity}%, transparent)`;
    vars["--card-blur"] = `${settings.cardBlur}px`;
  }
  // Only written when it differs from the stylesheet's built-in look (80% opaque, 8px blur, card colour).
  if (c.sidebar || settings.sidebarOpacity !== DEFAULT_SETTINGS.sidebarOpacity) {
    vars["--sidebar-bg"] = `color-mix(in srgb, var(--sidebar, var(--surface)) ${settings.sidebarOpacity}%, transparent)`;
  }
  if (settings.sidebarBlur !== DEFAULT_SETTINGS.sidebarBlur) vars["--sidebar-blur"] = `${settings.sidebarBlur}px`;
  return { vars, bg: custom ? "custom" : "default" };
}

// --------------------------------------------------------------------------
// Contrast (WCAG 2.x), so the settings page can warn about unreadable combinations
// --------------------------------------------------------------------------

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour in effect for a key: the person's override, else the built-in one. */
export const effectiveColor = (settings: UserSettings, mode: ThemeMode, key: ColorKey): string =>
  settings.colors[mode][key] ?? (key === "sidebar" ? effectiveColor(settings, mode, "surface") : DEFAULT_COLORS[mode][key]);

/** Effective page background colour, for contrast checks. */
export const effectiveCanvas = (settings: UserSettings, mode: ThemeMode): string =>
  settings.background.type === "color" ? settings.background.color : DEFAULT_CANVAS[mode];

export interface ContrastWarning {
  message: string;
  ratio: number;
}

/** Slightly under WCAG AA (4.5) so the built-in button colours, which sit at 4.47, never warn. */
const MIN_TEXT = 4.0;

export function contrastWarnings(settings: UserSettings, mode: ThemeMode = settings.mode): ContrastWarning[] {
  const col = (k: ColorKey) => effectiveColor(settings, mode, k);
  const pairs: Array<[string, string, string]> = [
    ["Text on cards", col("ink"), col("surface")],
    ["Headings on cards", col("heading"), col("surface")],
    ["Button text on buttons", col("accentInk"), col("accent")],
  ];
  if (settings.sidebarOpacity >= 70) pairs.push(["Text on the sidebar", col("ink"), col("sidebar")]);
  if (settings.background.type !== "image") pairs.push(["Text on the page background", col("ink"), effectiveCanvas(settings, mode)]);
  return pairs
    .map(([label, fg, bgc]) => ({ label, ratio: contrastRatio(fg, bgc) }))
    .filter((p) => p.ratio < MIN_TEXT)
    .map((p) => ({ message: `${p.label} is hard to read`, ratio: p.ratio }));
}
