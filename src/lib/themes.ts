// Slide themes, layouts and transitions (approved in docs/design/themes.html).
// A theme is colors + PowerPoint-safe fonts + decorative shapes + a default
// transition. The transition is only a default: each deck can change it.

import { contrast, fixContrast, hexToHsl, rotateHue } from "./color";

export type ThemeId = "clean" | "warm" | "bold" | "fresh" | "calm" | "playful";
export type LayoutId = "title" | "bullets" | "cols" | "statement" | "question" | "video";
export type TransitionId = "fade" | "wipe" | "push" | "cover" | "split" | "zoom" | "none";

// Decorative shapes are drawn on a 160 x 90 grid (the slide's 16:9 box).
export type Deco =
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill: string; alpha?: number }
  | { kind: "ellipse"; cx: number; cy: number; r: number; fill?: string; line?: string; lineW?: number; alpha?: number }
  | { kind: "poly"; points: [number, number][]; fill: string; alpha?: number }
  | { kind: "frame"; x: number; y: number; w: number; h: number; line: string; lineW: number; alpha?: number }
  | { kind: "shape"; geom: string; x: number; y: number; size: number; fill: string; alpha?: number; rotate?: number };

export type Theme = {
  id: ThemeId;
  name: string;
  about: string; // what it looks like, for the AI choosing a design
  bg: string;
  ink: string;
  title: string;
  muted: string;
  accent: string;
  label: string; // accent-colored text with enough contrast
  card: string;
  discussBg: string;
  player: string;
  headFont: string;
  bodyFont: string;
  headBold: boolean;
  headCaps: boolean;
  rounded: boolean; // rounded cards
  cardShadow?: string; // offset shadow color (Playful)
  cardLine?: string; // card outline color (Calm)
  bulletChar: string;
  contentRight: number; // how much room (grid units) to keep clear on the right for shapes
  transition: TransitionId;
  deco: (layout: LayoutId) => Deco[];
};

const dots = (): Deco[] => {
  const out: Deco[] = [];
  for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) out.push({ kind: "ellipse", cx: 136 + x * 4.5, cy: 6 + y * 4.5, r: 0.9, fill: "4FB3BF" });
  return out;
};

export const themes: Record<ThemeId, Theme> = {
  clean: {
    id: "clean", name: "Clean", about: "white background, navy and bright blue, plain and businesslike",
    bg: "FFFFFF", ink: "1F1F1F", title: "0B2F6B", muted: "5F6368", accent: "0B57D0", label: "0842A0", card: "F0F4F9", discussBg: "E8F0FE", player: "1F2A44",
    headFont: "Calibri Light", bodyFont: "Calibri", headBold: false, headCaps: false, rounded: false, bulletChar: "25A0", contentRight: 0, transition: "fade",
    deco: (l) => l === "title"
      ? [{ kind: "rect", x: 0, y: 0, w: 6, h: 90, fill: "0B57D0" }, { kind: "rect", x: 118, y: 58, w: 42, h: 32, fill: "E8F0FE" }, { kind: "rect", x: 130, y: 66, w: 30, h: 24, fill: "D3E3FD" }]
      : [{ kind: "rect", x: 0, y: 0, w: 160, h: 2.2, fill: "0B57D0" }, { kind: "rect", x: 148, y: 84, w: 6, h: 2, fill: "0B57D0" }],
  },
  warm: {
    id: "warm", name: "Warm", about: "cream background, rust orange and brown, soft circles, friendly",
    bg: "FBF6EE", ink: "3B2A20", title: "3B2A20", muted: "7A6352", accent: "C0582F", label: "9A3F1C", card: "FFFFFF", discussBg: "F6E6D6", player: "5B3A2A",
    headFont: "Georgia", bodyFont: "Calibri", headBold: true, headCaps: false, rounded: true, bulletChar: "25CF", contentRight: 0, transition: "wipe",
    deco: (l) => [
      { kind: "ellipse", cx: 160, cy: 92, r: l === "title" ? 46 : 22, fill: "E9C9A8", alpha: 45 },
      { kind: "ellipse", cx: l === "title" ? 128 : 146, cy: l === "title" ? 86 : 90, r: l === "title" ? 22 : 10, fill: "C0582F", alpha: 75 },
      l === "title" ? { kind: "rect", x: 11, y: 22.5, w: 16, h: 1, fill: "C0582F" } : { kind: "rect", x: 11, y: 6.2, w: 16, h: 0.7, fill: "C0582F" },
    ],
  },
  bold: {
    id: "bold", name: "Bold", about: "dark navy background, yellow accents, capital headings, high energy",
    bg: "0F1B3D", ink: "FFFFFF", title: "FFFFFF", muted: "C4CBE0", accent: "FFC629", label: "FFC629", card: "1B2A57", discussBg: "1B2A57", player: "000000",
    headFont: "Arial Black", bodyFont: "Arial", headBold: false, headCaps: true, rounded: false, bulletChar: "25A0", contentRight: 22, transition: "push",
    deco: (l) => l === "title"
      ? [{ kind: "poly", points: [[112, 0], [160, 0], [160, 90], [84, 90]], fill: "FFC629" }, { kind: "poly", points: [[104, 0], [110, 0], [82, 90], [76, 90]], fill: "FFC629", alpha: 50 }]
      : [{ kind: "poly", points: [[146, 0], [160, 0], [160, 90], [132, 90]], fill: "FFC629" }, { kind: "rect", x: 11, y: 5.6, w: 14, h: 1.6, fill: "FFC629" }],
  },
  fresh: {
    id: "fresh", name: "Fresh", about: "white background, teal and green bubbles, light and modern",
    bg: "FFFFFF", ink: "10302E", title: "0B4F48", muted: "4C6B68", accent: "0F8B7E", label: "0B6B61", card: "E7F6F1", discussBg: "E7F6F1", player: "0B4F48",
    headFont: "Century Gothic", bodyFont: "Calibri", headBold: true, headCaps: false, rounded: true, bulletChar: "25CF", contentRight: 10, transition: "cover",
    deco: (l) => [
      { kind: "ellipse", cx: l === "title" ? 150 : 156, cy: l === "title" ? 12 : 4, r: l === "title" ? 24 : 12, fill: "7BD389", alpha: 45 },
      { kind: "ellipse", cx: l === "title" ? 134 : 146, cy: l === "title" ? 30 : 12, r: l === "title" ? 14 : 8, fill: "0F8B7E", alpha: 45 },
      ...(l === "title" ? [{ kind: "ellipse", cx: 22, cy: 80, r: 6, fill: "0F8B7E", alpha: 80 } as Deco] : []),
    ],
  },
  calm: {
    id: "calm", name: "Calm", about: "pale gray-lilac background, purple, thin lines and serif headings, quiet",
    bg: "F3F2F7", ink: "2E2A3B", title: "2E2A3B", muted: "625B75", accent: "6B4FA0", label: "553C86", card: "FFFFFF", discussBg: "E7E1F3", player: "3B2F57",
    headFont: "Garamond", bodyFont: "Gill Sans MT", headBold: false, headCaps: false, rounded: false, cardLine: "D9D2EA", bulletChar: "25CF", contentRight: 0, transition: "split",
    deco: (l) => [
      { kind: "frame", x: 4, y: 4, w: 152, h: 82, line: "6B4FA0", lineW: 0.75, alpha: 40 },
      { kind: "ellipse", cx: l === "title" ? 128 : 150, cy: l === "title" ? 45 : 80, r: l === "title" ? 34 : 18, line: "6B4FA0", lineW: 1, alpha: 65 },
    ],
  },
  playful: {
    id: "playful", name: "Playful", about: "warm white background, coral, yellow and teal dots, fun",
    bg: "FFF8F3", ink: "33211C", title: "33211C", muted: "6E5149", accent: "F2665A", label: "C23B30", card: "FFFFFF", discussBg: "FFF0C9", player: "4FB3BF",
    headFont: "Trebuchet MS", bodyFont: "Trebuchet MS", headBold: true, headCaps: false, rounded: true, cardShadow: "FFC857", bulletChar: "25CF", contentRight: 6, transition: "zoom",
    deco: (l) => [
      ...dots(),
      { kind: "ellipse", cx: 14, cy: l === "title" ? 92 : 100, r: l === "title" ? 22 : 20, fill: "FFC857", alpha: 20 },
      ...(l === "title" ? [{ kind: "ellipse", cx: 132, cy: 68, r: 14, fill: "F2665A", alpha: 15 } as Deco] : []),
    ],
  },
};

export const themeList = Object.values(themes);

// ---------- custom designs ----------
//
// When a manager's instructions ask for a look none of the themes has, the AI
// makes a custom design: one of the themes (its shapes and layout) with some
// colors and maybe fonts changed. Stored on the training next to `theme`.

export const paletteKeys = ["bg", "ink", "title", "muted", "accent", "label", "card", "discussBg", "player"] as const;
export type PaletteKey = (typeof paletteKeys)[number];

export type CustomDesign = {
  name: string; // short name the AI gave it, e.g. "Citrus"
  colors: Partial<Record<PaletteKey, string>>; // only the colors it changed
  headFont?: string;
  bodyFont?: string;
  motif?: MotifId; // decorative graphics on every slide, e.g. stars
  motifColor?: string; // their own color (hex); the accent when not set
};

// Decorative graphics a design can add ("star graphics", "hearts"): a few
// small shapes in the accent color, in a corner that no theme's text uses.
// The value is PowerPoint's preset shape name.
export const motifs = {
  star: { geom: "star5", name: "Stars" },
  sparkle: { geom: "star4", name: "Sparkles" },
  heart: { geom: "heart", name: "Hearts" },
  circle: { geom: "ellipse", name: "Circles" },
  triangle: { geom: "triangle", name: "Triangles" },
  diamond: { geom: "diamond", name: "Diamonds" },
  hexagon: { geom: "hexagon", name: "Hexagons" },
  cloud: { geom: "cloud", name: "Clouds" },
  lightning: { geom: "lightningBolt", name: "Lightning bolts" },
  sun: { geom: "sun", name: "Suns" },
  moon: { geom: "moon", name: "Moons" },
} as const;
export type MotifId = keyof typeof motifs;
export const motifIds = Object.keys(motifs) as MotifId[];

// Where the motif goes, on the 160 x 90 grid. Title slides: a cluster under
// the subtitle; other slides: the bottom-left margin left of the content.
const motifSpots: Record<"title" | "other", { x: number; y: number; size: number; alpha: number; rotate: number }[]> = {
  title: [
    { x: 30, y: 74, size: 8, alpha: 0, rotate: -10 },
    { x: 41, y: 78, size: 5, alpha: 30, rotate: 12 },
    { x: 49, y: 75, size: 3.5, alpha: 50, rotate: -6 },
    { x: 55, y: 81, size: 2.5, alpha: 60, rotate: 8 },
  ],
  other: [
    { x: 2.5, y: 76, size: 5, alpha: 20, rotate: -8 },
    { x: 4, y: 83.5, size: 3, alpha: 45, rotate: 10 },
    { x: 8, y: 80.5, size: 2.2, alpha: 55, rotate: -4 },
  ],
};

function motifDeco(motif: MotifId | undefined, layout: LayoutId, color: string): Deco[] {
  const m = motif && motifs[motif];
  if (!m) return [];
  return motifSpots[layout === "title" ? "title" : "other"].map((s) => ({ kind: "shape", geom: m.geom, fill: color, ...s }));
}

/** Fonts a custom design may use: the themes' own fonts plus common ones that
 * come with Windows and Office, so the .pptx looks the same when presented. */
export const safeFonts = [
  ...new Set(Object.values(themes).flatMap((t) => [t.headFont, t.bodyFont])),
  "Verdana",
  "Tahoma",
  "Segoe UI",
  "Cambria",
  "Palatino Linotype",
  "Franklin Gothic Medium",
];

/** A theme with a custom design applied. Colors the AI didn't set follow the
 * new accent: their hue turns by as much as the accent's did. */
export function resolveTheme(id: ThemeId, design?: CustomDesign | null): Theme {
  const base = themes[id];
  if (!design) return base;
  const given = design.colors;
  const delta = given.accent ? hexToHsl(given.accent)[0] - hexToHsl(base.accent)[0] : 0;
  const follow = (c: string) => (delta ? rotateHue(c, delta) : c);
  // Shapes drawn in one of the base colors take that color's new value.
  const swap = new Map<string, string>();
  for (const k of paletteKeys) if (given[k]) swap.set(base[k].toUpperCase(), given[k]!);
  const shape = (c: string) => swap.get(c.toUpperCase()) ?? follow(c);
  const palette = Object.fromEntries(paletteKeys.map((k) => [k, given[k] ?? follow(base[k])])) as Record<PaletteKey, string>;
  return {
    ...base,
    ...palette,
    name: design.name,
    headFont: design.headFont ?? base.headFont,
    bodyFont: design.bodyFont ?? base.bodyFont,
    cardShadow: base.cardShadow && shape(base.cardShadow),
    cardLine: base.cardLine && shape(base.cardLine),
    deco: (l) => [
      ...base.deco(l).map((d) => ({
        ...d,
        ...("fill" in d && d.fill ? { fill: shape(d.fill) } : {}),
        ...("line" in d && d.line ? { line: shape(d.line) } : {}),
      })),
      ...motifDeco(design.motif, l, design.motifColor ?? palette.accent),
    ],
  };
}

// Which text sits on which background, and the contrast it needs (WCAG AA:
// 4.5:1 for normal text, 3:1 for big headings).
const textPairs: { fg: PaletteKey; on: PaletteKey[]; min: number; what: string }[] = [
  { fg: "ink", on: ["bg", "card", "discussBg"], min: 4.5, what: "body text" },
  { fg: "title", on: ["bg"], min: 3, what: "titles" },
  { fg: "muted", on: ["bg"], min: 4.5, what: "subtitles and captions" },
  { fg: "label", on: ["bg", "card", "discussBg"], min: 4.5, what: "labels and column headings" },
];

/** Text colors in a theme that are too hard to read, in plain words for the AI. */
export function contrastProblems(t: Theme): string[] {
  const out: string[] = [];
  for (const p of textPairs)
    for (const b of p.on) {
      const r = contrast(t[p.fg], t[b]);
      if (r < p.min) out.push(`${p.fg} (${p.what}, ${t[p.fg]}) on ${b} (${t[b]}) is ${r.toFixed(1)}:1, needs ${p.min}:1`);
    }
  return out;
}

/** The design with its text colors made readable, changing as little as possible. */
export function fixDesignContrast(id: ThemeId, design: CustomDesign): CustomDesign {
  const t = resolveTheme(id, design);
  const colors = { ...design.colors };
  for (const p of textPairs) {
    const fixed = fixContrast(t[p.fg], p.on.map((b) => t[b]), p.min);
    if (fixed !== t[p.fg]) colors[p.fg] = fixed;
  }
  return { ...design, colors };
}

export const layouts: { id: LayoutId; name: string }[] = [
  { id: "title", name: "Title" },
  { id: "bullets", name: "Title + bullets" },
  { id: "cols", name: "Two columns" },
  { id: "statement", name: "Big statement" },
  { id: "question", name: "Question focus" },
  { id: "video", name: "Video" },
];

export const transitionList: { id: TransitionId; name: string }[] = [
  { id: "fade", name: "Fade" },
  { id: "wipe", name: "Wipe" },
  { id: "push", name: "Push" },
  { id: "cover", name: "Cover" },
  { id: "split", name: "Split" },
  { id: "zoom", name: "Zoom" },
  { id: "none", name: "None" },
];
