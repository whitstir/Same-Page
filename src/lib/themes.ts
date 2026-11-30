// Slide themes, layouts and transitions (approved in docs/design/themes.html).
// A theme is colors + PowerPoint-safe fonts + decorative shapes + a default
// transition. The transition is only a default: each deck can change it.

export type ThemeId = "clean" | "warm" | "bold" | "fresh" | "calm" | "playful";
export type LayoutId = "title" | "bullets" | "cols" | "statement" | "question" | "video";
export type TransitionId = "fade" | "wipe" | "push" | "cover" | "split" | "zoom" | "none";

// Decorative shapes are drawn on a 160 x 90 grid (the slide's 16:9 box).
export type Deco =
  | { kind: "rect"; x: number; y: number; w: number; h: number; fill: string; alpha?: number }
  | { kind: "ellipse"; cx: number; cy: number; r: number; fill?: string; line?: string; lineW?: number; alpha?: number }
  | { kind: "poly"; points: [number, number][]; fill: string; alpha?: number }
  | { kind: "frame"; x: number; y: number; w: number; h: number; line: string; lineW: number; alpha?: number };

export type Theme = {
  id: ThemeId;
  name: string;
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
    id: "clean", name: "Clean",
    bg: "FFFFFF", ink: "1F1F1F", title: "0B2F6B", muted: "5F6368", accent: "0B57D0", label: "0842A0", card: "F0F4F9", discussBg: "E8F0FE", player: "1F2A44",
    headFont: "Calibri Light", bodyFont: "Calibri", headBold: false, headCaps: false, rounded: false, bulletChar: "25A0", contentRight: 0, transition: "fade",
    deco: (l) => l === "title"
      ? [{ kind: "rect", x: 0, y: 0, w: 6, h: 90, fill: "0B57D0" }, { kind: "rect", x: 118, y: 58, w: 42, h: 32, fill: "E8F0FE" }, { kind: "rect", x: 130, y: 66, w: 30, h: 24, fill: "D3E3FD" }]
      : [{ kind: "rect", x: 0, y: 0, w: 160, h: 2.2, fill: "0B57D0" }, { kind: "rect", x: 148, y: 84, w: 6, h: 2, fill: "0B57D0" }],
  },
  warm: {
    id: "warm", name: "Warm",
    bg: "FBF6EE", ink: "3B2A20", title: "3B2A20", muted: "7A6352", accent: "C0582F", label: "9A3F1C", card: "FFFFFF", discussBg: "F6E6D6", player: "5B3A2A",
    headFont: "Georgia", bodyFont: "Calibri", headBold: true, headCaps: false, rounded: true, bulletChar: "25CF", contentRight: 0, transition: "wipe",
    deco: (l) => [
      { kind: "ellipse", cx: 160, cy: 92, r: l === "title" ? 46 : 22, fill: "E9C9A8", alpha: 45 },
      { kind: "ellipse", cx: l === "title" ? 128 : 146, cy: l === "title" ? 86 : 90, r: l === "title" ? 22 : 10, fill: "C0582F", alpha: 75 },
      l === "title" ? { kind: "rect", x: 11, y: 22.5, w: 16, h: 1, fill: "C0582F" } : { kind: "rect", x: 11, y: 6.2, w: 16, h: 0.7, fill: "C0582F" },
    ],
  },
  bold: {
    id: "bold", name: "Bold",
    bg: "0F1B3D", ink: "FFFFFF", title: "FFFFFF", muted: "C4CBE0", accent: "FFC629", label: "FFC629", card: "1B2A57", discussBg: "1B2A57", player: "000000",
    headFont: "Arial Black", bodyFont: "Arial", headBold: false, headCaps: true, rounded: false, bulletChar: "25A0", contentRight: 22, transition: "push",
    deco: (l) => l === "title"
      ? [{ kind: "poly", points: [[112, 0], [160, 0], [160, 90], [84, 90]], fill: "FFC629" }, { kind: "poly", points: [[104, 0], [110, 0], [82, 90], [76, 90]], fill: "FFC629", alpha: 50 }]
      : [{ kind: "poly", points: [[146, 0], [160, 0], [160, 90], [132, 90]], fill: "FFC629" }, { kind: "rect", x: 11, y: 5.6, w: 14, h: 1.6, fill: "FFC629" }],
  },
  fresh: {
    id: "fresh", name: "Fresh",
    bg: "FFFFFF", ink: "10302E", title: "0B4F48", muted: "4C6B68", accent: "0F8B7E", label: "0B6B61", card: "E7F6F1", discussBg: "E7F6F1", player: "0B4F48",
    headFont: "Century Gothic", bodyFont: "Calibri", headBold: true, headCaps: false, rounded: true, bulletChar: "25CF", contentRight: 10, transition: "cover",
    deco: (l) => [
      { kind: "ellipse", cx: l === "title" ? 150 : 156, cy: l === "title" ? 12 : 4, r: l === "title" ? 24 : 12, fill: "7BD389", alpha: 45 },
      { kind: "ellipse", cx: l === "title" ? 134 : 146, cy: l === "title" ? 30 : 12, r: l === "title" ? 14 : 8, fill: "0F8B7E", alpha: 45 },
      ...(l === "title" ? [{ kind: "ellipse", cx: 22, cy: 80, r: 6, fill: "0F8B7E", alpha: 80 } as Deco] : []),
    ],
  },
  calm: {
    id: "calm", name: "Calm",
    bg: "F3F2F7", ink: "2E2A3B", title: "2E2A3B", muted: "625B75", accent: "6B4FA0", label: "553C86", card: "FFFFFF", discussBg: "E7E1F3", player: "3B2F57",
    headFont: "Garamond", bodyFont: "Gill Sans MT", headBold: false, headCaps: false, rounded: false, bulletChar: "25CF", contentRight: 0, transition: "split",
    deco: (l) => [
      { kind: "frame", x: 4, y: 4, w: 152, h: 82, line: "6B4FA0", lineW: 0.75, alpha: 40 },
      { kind: "ellipse", cx: l === "title" ? 128 : 150, cy: l === "title" ? 45 : 80, r: l === "title" ? 34 : 18, line: "6B4FA0", lineW: 1, alpha: 65 },
    ],
  },
  playful: {
    id: "playful", name: "Playful",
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
