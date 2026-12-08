// Builds a real .pptx from a deck plan (what the AI writes: one layout and its
// text per slide) in a theme. Every training is stored as this .pptx file, so
// the editor, the AI and downloads all work on the same file.
//
// Content shapes are named "sp:<role>" (the title also carries the layout,
// "sp:title@bullets"), which lets a slide be rebuilt in another theme without
// losing text edits. See pptxDoc.ts for reading and editing the file.

import type { Slide } from "./data";
import { themes, type Deco, type LayoutId, type Theme, type ThemeId, type TransitionId } from "./themes";

export type DeckSlide = {
  layout: LayoutId;
  kind: Slide["kind"];
  title: string;
  kicker?: string; // small label above the title (title and question slides)
  subtitle?: string; // title slide
  bullets?: string[];
  prompt?: string; // "Discuss:" box, or the question on a question slide
  left?: { heading: string; bullets: string[] };
  right?: { heading: string; bullets: string[] };
  video?: { title: string; url: string };
  videoQuery?: string; // what to look for, when no video was found yet
  slotHint?: string; // the second line in an empty video spot
  notes: string;
  minutes: number;
};

const W = 13.333; // LAYOUT_WIDE, inches
const U = W / 160; // one unit of the 160 x 90 design grid

/** "https://www.youtube.com/watch?v=ID" (or youtu.be) to the embed link PowerPoint plays. */
export function youtubeEmbed(url: string) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  return m ? `https://www.youtube.com/embed/${m[1]}` : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Pptx = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PSlide = any;

function drawDeco(pptx: Pptx, slide: PSlide, d: Deco) {
  const alpha = d.alpha ?? 0;
  if (d.kind === "rect") {
    slide.addShape(pptx.ShapeType.rect, { x: d.x * U, y: d.y * U, w: d.w * U, h: d.h * U, fill: { color: d.fill, transparency: alpha }, line: { type: "none" }, objectName: "deco" });
  } else if (d.kind === "frame") {
    slide.addShape(pptx.ShapeType.rect, { x: d.x * U, y: d.y * U, w: d.w * U, h: d.h * U, fill: { type: "none" }, line: { color: d.line, width: d.lineW, transparency: alpha }, objectName: "deco" });
  } else if (d.kind === "ellipse") {
    slide.addShape(pptx.ShapeType.ellipse, {
      x: (d.cx - d.r) * U, y: (d.cy - d.r) * U, w: 2 * d.r * U, h: 2 * d.r * U,
      fill: d.fill ? { color: d.fill, transparency: alpha } : { type: "none" },
      line: d.line ? { color: d.line, width: d.lineW ?? 1, transparency: alpha } : { type: "none" },
      objectName: "deco",
    });
  } else if (d.kind === "shape") {
    slide.addShape(d.geom, {
      x: d.x * U, y: d.y * U, w: d.size * U, h: d.size * U, rotate: d.rotate ?? 0,
      fill: { color: d.fill, transparency: alpha }, line: { type: "none" }, objectName: "deco",
    });
  } else {
    const xs = d.points.map((p) => p[0]);
    const ys = d.points.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    slide.addShape(pptx.ShapeType.custGeom, {
      x: x0 * U, y: y0 * U, w: (Math.max(...xs) - x0) * U, h: (Math.max(...ys) - y0) * U,
      fill: { color: d.fill, transparency: alpha }, line: { type: "none" }, objectName: "deco",
      points: [...d.points.map(([x, y], i) => ({ x: (x - x0) * U, y: (y - y0) * U, ...(i === 0 ? { moveTo: true } : {}) })), { close: true }],
    });
  }
}

function addSlide(pptx: Pptx, s: DeckSlide, t: Theme) {
  const themeId = t.id;
  const slide = pptx.addSlide();
  slide.background = { color: t.bg };
  for (const d of t.deco(s.layout)) drawDeco(pptx, slide, d);

  const left = (themeId === "clean" && s.layout === "title" ? 15 : 11) * U;
  const right = (11 + t.contentRight + (themeId === "bold" && s.layout === "title" ? 39 : 0)) * U;
  const w = W - left - right;
  const head = { fontFace: t.headFont, color: t.title, bold: t.headBold, margin: 0, valign: "top" as const };
  const body = { fontFace: t.bodyFont, color: t.ink, margin: 0, valign: "top" as const };
  const bulletRuns = (items: string[], size: number) =>
    items.map((b) => ({ text: b, options: { bullet: { code: t.bulletChar }, paraSpaceAfter: 8, fontSize: size } }));
  const titleBox = (y = 0.75, h = 1.2, size = 34) =>
    slide.addText(s.title, { ...head, x: left, y, w, h, fontSize: size, fit: "shrink", objectName: `sp:title@${s.layout}` });

  if (s.layout === "title") {
    if (s.kicker) slide.addText(s.kicker, { ...body, x: left, y: 2.2, w, h: 0.4, fontSize: 13, bold: true, color: t.label, charSpacing: 2, objectName: "sp:kicker" });
    slide.addText(s.title, { ...head, x: left, y: 2.65, w: Math.min(w, 8.2), h: 2.4, fontSize: 48, fit: "shrink", objectName: "sp:title@title" });
    if (s.subtitle) slide.addText(s.subtitle, { ...body, x: left, y: 5.15, w, h: 0.5, fontSize: 18, color: t.muted, objectName: "sp:subtitle" });
  } else if (s.layout === "bullets") {
    titleBox();
    slide.addText(bulletRuns(s.bullets ?? [], 22), { ...body, x: left, y: 2.1, w, h: s.prompt ? 3.5 : 4.6, fit: "shrink", objectName: "sp:bullets" });
    if (s.prompt) {
      slide.addShape(pptx.ShapeType.rect, { x: left, y: 5.85, w, h: 0.9, fill: { color: t.discussBg }, line: { type: "none" }, objectName: "deco" });
      slide.addShape(pptx.ShapeType.rect, { x: left, y: 5.85, w: 0.08, h: 0.9, fill: { color: t.accent }, line: { type: "none" }, objectName: "deco" });
      slide.addText([{ text: "Discuss: ", options: { bold: true, color: t.label } }, { text: s.prompt }], {
        ...body, x: left + 0.25, y: 5.85, w: w - 0.4, h: 0.9, fontSize: 18, valign: "middle", fit: "shrink", objectName: "sp:prompt",
      });
    }
  } else if (s.layout === "cols") {
    titleBox();
    const gap = 0.35;
    const cw = (w - gap) / 2;
    ([["l", s.left], ["r", s.right]] as const).forEach(([side, col], k) => {
      const x = left + k * (cw + gap);
      if (t.cardShadow) slide.addShape(pptx.ShapeType.roundRect, { x: x + 0.08, y: 2.18, w: cw, h: 4.4, rectRadius: 0.15, fill: { color: t.cardShadow }, line: { type: "none" }, objectName: "deco" });
      slide.addShape(t.rounded ? pptx.ShapeType.roundRect : pptx.ShapeType.rect, {
        x, y: 2.1, w: cw, h: 4.4, rectRadius: 0.15, fill: { color: t.card }, line: t.cardLine ? { color: t.cardLine, width: 1 } : { type: "none" }, objectName: "deco",
      });
      slide.addText(col?.heading ?? "", { ...head, x: x + 0.3, y: 2.35, w: cw - 0.6, h: 0.5, fontSize: 20, color: t.label, bold: true, objectName: `sp:${side}h` });
      slide.addText(bulletRuns(col?.bullets ?? [], 18), { ...body, x: x + 0.3, y: 2.95, w: cw - 0.6, h: 3.35, fit: "shrink", objectName: `sp:${side}b` });
    });
  } else if (s.layout === "statement") {
    slide.addShape(pptx.ShapeType.rect, { x: W / 2 - 0.8, y: 2.55, w: 1.6, h: 0.1, fill: { color: t.accent }, line: { type: "none" }, objectName: "deco" });
    slide.addText(s.title, { ...head, x: left + 0.8, y: 2.9, w: w - 1.6, h: 2.4, fontSize: 40, align: "center", fit: "shrink", objectName: "sp:title@statement" });
  } else if (s.layout === "question") {
    slide.addText("?", { fontFace: t.headFont, x: W - 4.6, y: 2.2, w: 4, h: 6, fontSize: 320, bold: true, color: t.accent, transparency: 84, margin: 0, objectName: "deco" });
    if (s.kicker) slide.addText(s.kicker, { ...body, x: left, y: 2.0, w, h: 0.4, fontSize: 13, bold: true, color: t.label, charSpacing: 2, objectName: "sp:kicker" });
    slide.addText(s.title, { fontFace: t.headFont, color: t.title, bold: t.headBold, margin: 0, valign: "top", x: left, y: 2.5, w: Math.min(w, 9.5), h: 3, fontSize: 34, fit: "shrink", objectName: "sp:title@question" });
  } else {
    titleBox();
    const link = s.video ? youtubeEmbed(s.video.url) : null;
    const vw = Math.min(w, 7.7);
    if (link) slide.addMedia({ type: "online", link, x: left, y: 2.05, w: vw, h: vw * 0.5625, objectName: "sp:video" });
    else {
      // No video yet: a dashed spot the manager (or the AI) can fill in the editor.
      slide.addText(
        [
          { text: "Add a video here", options: { bold: true, fontSize: 20, color: t.label, breakLine: true } },
          { text: s.slotHint ?? (s.videoQuery ? `Suggested search: ${s.videoQuery}` : "No checked video was found for this slide."), options: { fontSize: 14, color: t.muted } },
        ],
        {
          fontFace: t.bodyFont, x: left, y: 2.05, w: vw, h: vw * 0.5625, align: "center", valign: "middle", margin: 12,
          fill: { color: t.card }, line: { color: t.accent, width: 1.5, dashType: "dash" }, objectName: "videoslot",
        },
      );
    }
    if (s.video) slide.addText([{ text: s.video.title, options: { hyperlink: { url: s.video.url } } }, { text: " · YouTube. Plays in PowerPoint for Microsoft 365." }], {
      ...body, x: left, y: 6.55, w, h: 0.4, fontSize: 12, color: t.muted, objectName: "sp:videocap",
    });
  }
  slide.addNotes(s.notes || " ");
}

/** Build the deck in a theme (or a custom design, see resolveTheme). Returns the .pptx bytes with the transition applied. */
export async function buildDeck(slides: DeckSlide[], theme: ThemeId | Theme, transition: TransitionId, title: string): Promise<Uint8Array> {
  const t = typeof theme === "string" ? themes[theme] : theme;
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = title;
  pptx.theme = { headFontFace: t.headFont, bodyFontFace: t.bodyFont };
  for (const s of slides) addSlide(pptx, s, t);
  const bytes = (await pptx.write({ outputType: "uint8array" })) as Uint8Array;
  const { PptxDoc } = await import("./pptxDoc");
  const doc = await PptxDoc.load(bytes);
  doc.setTransition(transition);
  // Capitals are a font setting (PowerPoint's "All Caps"), not typed in, so
  // switching to a theme without them gives back normal case.
  doc.setAllCaps(t.headCaps ? ["sp:title", "sp:kicker"] : ["sp:kicker"]);
  return doc.save();
}

/** A one-slide deck holding just this video, for PptxDoc.insertVideo. */
export function videoSource(video: { title: string; url: string }): Promise<Uint8Array> {
  return buildDeck([{ layout: "video", kind: "video", title: video.title, video, notes: "", minutes: 1 }], "clean", "none", video.title);
}

/** The old in-app slide format (sample data) as a deck plan. */
export function planFromSlides(slides: Slide[], topic: string): DeckSlide[] {
  return slides.map((s, i) => {
    const base = { kind: s.kind, title: s.title, notes: s.notes, minutes: s.minutes };
    if (i === 0 && s.kind === "intro") return { ...base, layout: "title", title: topic, kicker: `Team discussion · ${slides.reduce((a, x) => a + x.minutes, 0)} min`, subtitle: s.bullets.join(" · ") };
    if (s.kind === "video" && s.videoUrl) return { ...base, layout: "video", video: { title: s.videoTitle ?? "Video", url: s.videoUrl } };
    if (s.kind === "discussion" && s.prompt && !s.bullets.length) return { ...base, layout: "question", title: s.prompt, kicker: "Talk it over" };
    return { ...base, layout: "bullets", bullets: s.bullets, prompt: s.prompt };
  });
}
