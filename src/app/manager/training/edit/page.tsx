"use client";

// The slide editor. Every training is a real .pptx (see src/lib/deckStore.ts):
// text edits, reordering, transitions, themes and AI redesigns change that
// file in place, so nothing PowerPoint-specific (animations, transitions,
// pictures, fonts) is lost, including in decks the manager uploads.

import Link from "next/link";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import type { Slide } from "@/lib/data";
import { activeRules, aiErrorMessage, useAI, type VideoOption } from "@/lib/ai";
import { chooseDesign, describeDesign } from "@/lib/design";
import { aiLimits, type AiLimit, type LimitAction } from "@/lib/aiLimits";
import { downloadBytes, summarize, useDeck } from "@/lib/deckStore";
import { PptxDoc, type SlideOp, type SlideVideo } from "@/lib/pptxDoc";
import { buildDeck, videoSource, youtubeEmbed, type DeckSlide } from "@/lib/deck";
import { resolveTheme, themeList, themes, transitionList, type CustomDesign, type ThemeId, type TransitionId } from "@/lib/themes";
import { btn, btnSm, inputCls, MinutesInput, Modal, PageHeader } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SlideRender } from "@/components/SlideRender";
import { DragHandle, moved, SortableAnnouncer, useSortable } from "@/components/Sortable";
import { TrainingSteps } from "@/components/TrainingSteps";
import { Tour, type TourStop } from "@/components/Tour";
import { CreationProgress } from "@/components/CreationProgress";
import { AiWait, Spinner } from "@/components/AiWait";

const TOUR_SEEN = "samepage-editor-tour-seen";
const BANNER_HIDDEN = "samepage-editor-tour-banner-hidden";
const tourStops: TourStop[] = [
  { target: "slides", text: "Here's your whole deck. Want the scenario before the main idea? Just drag it by the little dots on the left." },
  { target: "revise", text: "Ask for whatever you'd like changed, for example ‘use simpler words.’ Keep or toss any edit the AI makes." },
  {
    target: "regenerate",
    text: "If a slide just isn't working, hit Regenerate this slide and the AI will write it again from scratch. Don't worry, you'll review it before anything changes.",
  },
  { target: "edit", text: "Prefer to just fix it yourself? That's totally fine; the Edit slide tab has every field." },
  { target: "upload", text: "Already have slides? Upload your own .pptx files and we'll keep everything in them, transitions and all." },
  { target: "schedule", text: "Once you're happy, hit Schedule discussion to pick a date, or leave it unscheduled for now." },
];

// Friendly names for the text boxes of generated slides.
const boxLabels: Record<string, string> = {
  title: "Title",
  kicker: "Small label",
  subtitle: "Subtitle",
  bullets: "Bullet points, one per line",
  prompt: "Discussion prompt",
  lh: "Left column heading",
  lb: "Left column points",
  rh: "Right column heading",
  rb: "Right column points",
  videocap: "Video caption",
};

/** A shape's own name as a field label, in sentence case like the others:
 * "closing label", "closing_label" or "closingLabel" → "Closing label". */
function fieldLabel(name: string): string {
  // Split camelCase only in one-word names, so "YouTube link" stays whole.
  const words = (/\s/.test(name.trim()) ? name : name.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // "Label" → "label", but "Q&A", "YouTube" and "AI" stay as they are.
    .replace(/\b([A-Z])([a-z]+)\b/g, (_, a: string, b: string) => a.toLowerCase() + b);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// How long the AI usually takes per batch of 3 slides: wording-only edits are
// quicker than design changes.
const estimate = (slides: number, wording = false) => Math.ceil(slides / 3) * (wording ? 6 : 12);

const clock = (secs: number | null) => (secs === null ? "" : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`);

// A suggested change: design changes (ops), new words for some text boxes, or
// a video put on the slide (from `src`, at `box` or the slide's video spot),
// plus the design changes that make room for it.
type Box = { x: number; y: number; w: number; h: number };
type Change =
  | { kind: "design"; ops: SlideOp[] }
  | { kind: "words"; boxes: { id: string; text: string }[]; notes: string | null }
  | { kind: "video"; src: PptxDoc; box?: Box; ops: SlideOp[] };
type Proposal = { path: string; index: number; base: string; change: Change; summary: string; preview: Uint8Array | null; previewVideo?: SlideVideo | null };
// Videos the AI found for one slide, for the manager to pick from.
type VideoPick = { path: string; index: number; base: string; query: string; options: VideoOption[]; chosen?: string; working?: boolean };
// An "All slides" change to colors or fonts, as a new look for the whole deck.
type DeckLook = { choice: ThemeChoice; preview: Uint8Array | null; slide: number };
type ChatItem = {
  from: "you" | "ai";
  text: string;
  proposal?: Proposal;
  videoPick?: VideoPick;
  deckLook?: DeckLook;
  limit?: AiLimit; // something the AI can't do: its reply and a button to do it another way
  resolved?: "accepted" | "rejected";
  pending?: boolean;
  error?: boolean;
};
type AiBusy = null | "one" | "all" | "chat";

export default function EditorPage() {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading…</p>}>
      <Editor />
    </Suspense>
  );
}

function Editor() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const { trainings, updateTraining, team } = useStore();
  const t = trainings.find((x) => x.id === id);
  const deck = useDeck(t, team.theme);
  const doc = deck.doc;
  const ai = useAI();
  const rules = activeRules(team.rules);

  const [sel, setSel] = useState(0);
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [msg, setMsg] = useState("");
  const [scope, setScope] = useState<"slide" | "all">("slide");
  const [aiBusy, setAiBusy] = useState<AiBusy>(null);
  const thinking = aiBusy !== null;
  // The right sidebar shows either the AI chat or this slide's fields; it
  // stays as set while switching slides.
  const [panel, setPanel] = useState<"ai" | "edit">("ai");
  const [videoAdding, setVideoAdding] = useState(false); // embedding a pasted YouTube link
  const [addOpen, setAddOpen] = useState(false); // the + menu of slide templates
  const [adding, setAdding] = useState(false);
  const [touring, setTouring] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(false);
  const [busy, setBusy] = useState(""); // theme rebuild / upload in progress
  const [upload, setUpload] = useState<File | null>(null);
  const [themeAsk, setThemeAsk] = useState<{ choice: ThemeChoice; slides: number[] } | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [picker, setPicker] = useState<null | "theme" | "transition">(null);
  const [problem, setProblem] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const chatBox = useRef<HTMLDivElement>(null);

  // The tour starts by itself the first time a manager opens the editor.
  useEffect(() => {
    if (!localStorage.getItem(TOUR_SEEN)) setTouring(true);
    setBannerHidden(!!localStorage.getItem(BANNER_HIDDEN));
  }, []);
  const endTour = () => {
    localStorage.setItem(TOUR_SEEN, "1");
    setTouring(false);
  };

  // Newest exchange first: each request with its replies under it, then the
  // one before it, and so on.
  const chatOrder = chat
    .reduce<number[][]>((groups, c, k) => {
      if (c.from === "you" || !groups.length) groups.push([]);
      groups[groups.length - 1].push(k);
      return groups;
    }, [])
    .reverse()
    .flat();
  // The newest request is shown first, so jump to the top when one is sent.
  const requests = chat.filter((c) => c.from === "you").length;
  useEffect(() => {
    if (chatBox.current) chatBox.current.scrollTop = 0;
  }, [requests]);

  // Save the file (and redraw the slide) shortly after edits stop.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commitRef = useRef(deck.commit);
  commitRef.current = deck.commit;
  const flush = async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    await commitRef.current();
  };
  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flush, 500);
  };
  useEffect(() => () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      commitRef.current();
    }
  }, []);

  // Change the file, then refresh the slide summaries the rest of the app shows.
  const apply = (mutate: (d: PptxDoc) => void, meta?: (m: Slide[]) => Slide[], now = false) => {
    if (!doc || !t) return;
    mutate(doc);
    updateTraining(t.id, (x) => ({ ...x, slides: summarize(doc, meta ? meta(x.slides) : x.slides) }));
    if (now) flush();
    else scheduleSave();
  };

  const count = doc?.count ?? t?.slides.length ?? 0;
  const paths = doc ? doc.slidePaths() : [];
  const sortable = useSortable(count, (from, to) => {
    apply((d) => d.move(from, to), (m) => moved(m, from, to), true);
    setSel((cur) => (cur === from ? to : from < cur && cur <= to ? cur - 1 : to <= cur && cur < from ? cur + 1 : cur));
  });

  if (!t) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <p>That training wasn&apos;t found.</p>
        <Link href="/manager/trainings/">Back to Trainings</Link>
      </div>
    );
  }

  const i = Math.max(0, Math.min(sel, count - 1));
  const total = t.slides.reduce((a, s) => a + s.minutes, 0);
  const uploaded = t.source === "uploaded";
  const themeId: ThemeId = t.theme ?? team.theme;
  const look = resolveTheme(themeId, t.design); // the theme with the AI's custom design, if any

  // A pasted YouTube link, no AI: it fills this slide's "Add a video here"
  // spot, or replaces the video already there. Returns a problem, or "".
  const embedVideo = async (url: string): Promise<string> => {
    if (!doc) return "";
    if (!youtubeEmbed(url)) return "That isn't a YouTube video link. Copy the address of the video's page, like https://www.youtube.com/watch?v=…";
    setVideoAdding(true);
    try {
      await flush();
      const src = await PptxDoc.load(await videoSource({ title: "Video", url }));
      apply((d) => void d.setVideo(i, src), undefined, true);
      return "";
    } catch (e) {
      return aiErrorMessage(e);
    } finally {
      setVideoAdding(false);
    }
  };

  // The + menu: a new slide from a template, after this one, in the deck's look.
  const addSlide = async (plan: DeckSlide) => {
    if (!doc || adding) return;
    setAddOpen(false);
    setAdding(true);
    try {
      await flush();
      const one = await PptxDoc.load(await buildDeck([plan], look, "none", t.topic));
      doc.duplicate(i);
      await doc.graft(i + 1, one);
      doc.setNotes(i + 1, "");
      apply(() => {}, (m) => [...m.slice(0, i + 1), { kind: plan.kind, title: plan.title, bullets: [], notes: "", minutes: plan.minutes }, ...m.slice(i + 1)], true);
      setSel(i + 1);
      // A video slide needs its link next, which is in Edit slide.
      if (plan.layout === "video") setPanel("edit");
    } catch (e) {
      setProblem(aiErrorMessage(e));
    }
    setAdding(false);
  };
  const transition = doc ? doc.transition() : "none";
  const themeInfo = uploaded
    ? null
    : (() => {
        const th = look;
        return { name: th.name, headFont: th.headFont, bodyFont: th.bodyFont, colors: { background: th.bg, text: th.ink, title: th.title, accent: th.accent, label: th.label, card: th.card } };
      })();

  // ---------- AI ----------

  const applyChange = (d: PptxDoc, index: number, c: Change) => {
    if (c.kind === "design") d.applyOps(index, c.ops);
    else if (c.kind === "video") {
      // Same slide as when the suggestion was made, so the new shape gets the
      // same id and the room-making changes still point at the right shapes.
      d.insertVideo(index, c.src, c.box);
      if (c.ops.length) d.applyOps(index, c.ops);
    } else {
      for (const b of c.boxes) d.setText(index, b.id, b.text);
      if (c.notes !== null) d.setNotes(index, c.notes);
    }
  };

  const previewWith = async (index: number, c: Change) => {
    if (!deck.bytes) return null;
    const copy = await PptxDoc.load(deck.bytes);
    applyChange(copy, index, c);
    return copy.save();
  };

  // Everything asked so far in this session and what came of it, oldest
  // first, so a new edit doesn't undo or bring back an earlier one. Not shown
  // to the manager.
  const history = (): string[] => {
    const out: string[] = [];
    let asked = "";
    for (const c of chat) {
      if (c.from === "you") {
        asked = c.text;
        continue;
      }
      if (c.pending || c.error) continue;
      const state = (resolved: ChatItem["resolved"], stale: boolean) => resolved ?? (stale ? "not applied: the slide changed first" : "pending");
      if (c.proposal) out.push(`"${asked}": slide ${c.proposal.index + 1}, ${c.proposal.summary} (${state(c.resolved, isOutdated(c.proposal))})`);
      else if (c.deckLook) out.push(`"${asked}": whole deck, ${c.text}; design: ${describeDesign(c.deckLook.choice.theme, c.deckLook.choice.design)} (${state(c.resolved, false)})`);
      else if (c.videoPick) out.push(`"${asked}": slide ${c.videoPick.index + 1}, offered videos (${c.videoPick.chosen ? "one was picked" : "none picked yet"})`);
    }
    return out;
  };

  const runSlide = async (index: number, request: string, wording: boolean): Promise<ChatItem> => {
    if (!doc) throw new Error("The slides are still loading.");
    const path = doc.slidePaths()[index];
    const base = doc.slideXml(index);
    const common = { topic: t.topic, outline: Array.from({ length: doc.count }, (_, k) => doc.title(k)), index, request, rules, history: history() };
    let change: Change;
    let summary: string;
    if (wording) {
      const boxes = doc.textBoxes(index).map((b) => ({ id: b.id, label: boxLabels[b.name.slice(3).split("@")[0]] ?? fieldLabel(b.name), text: b.text }));
      const out = await ai.run("words", { ...common, boxes, notes: doc.notes(index) });
      change = { kind: "words", boxes: out.boxes.filter((b) => boxes.some((x) => x.id === b.id)), notes: out.notes };
      summary = out.summary;
    } else {
      const out = await ai.run("slide", { ...common, ...doc.describe(index), theme: themeInfo });
      change = { kind: "design", ops: out.ops };
      summary = out.summary;
    }
    const preview = await previewWith(index, change);
    summary = summary.replace(/\.$/, "");
    return { from: "ai", text: summary, proposal: { path, index, base, change, summary, preview } };
  };

  const ask = async (request: string, shown: string, which: "slide" | "all", kind: AiBusy) => {
    if (!doc || thinking) return;
    setAiBusy(kind);
    await flush();
    const targets = which === "all" ? Array.from({ length: doc.count }, (_, k) => k) : [i];
    setChat((c) => [
      ...c,
      { from: "you", text: which === "all" ? `All slides: ${shown}` : shown },
      { from: "ai", text: which === "all" ? `Working on all ${targets.length} slides…` : `Working on slide ${i + 1}…`, pending: true },
    ]);
    // Typed requests get a quick check first, so "hi" or "name my dog" don't
    // wait for a slide edit, and wording-only requests take the fast path.
    // Regenerate is always wording. If the check fails, treat it as design.
    let wording = kind !== "chat";
    if (kind === "chat") {
      const verdict = await ai
        .run("check", { topic: t.topic, request, limits: aiLimits.map(({ id, what }) => ({ id, what })) })
        .catch(() => ({ related: true, wordingOnly: false, video: false, deckStyle: false, limit: "" }));
      wording = verdict.wordingOnly;
      // Something the AI can't do: say so, and where to do it instead.
      const limit = aiLimits.find((l) => l.id === verdict.limit);
      if (limit) {
        setChat((c) => [...c.filter((x) => !x.pending), { from: "ai", text: limit.reply, limit }]);
        setAiBusy(null);
        return;
      }
      if (!verdict.related) {
        setChat((c) => [...c.filter((x) => !x.pending), { from: "ai", text: "Please input an instruction related to the slides." }]);
        setAiBusy(null);
        return;
      }
      // The same color or font change on every slide becomes the deck's own
      // design, so new slides, later edits and theme changes all keep it.
      if (verdict.deckStyle && which === "all" && !uploaded) {
        const replies = await proposeLook(request).catch((e): ChatItem[] => [{ from: "ai", text: aiErrorMessage(e), error: true }]);
        setChat((c) => [...c.filter((x) => !x.pending), ...replies]);
        setAiBusy(null);
        return;
      }
      if (verdict.video) {
        const replies = await findVideos(request, which).catch((e): ChatItem[] => [{ from: "ai", text: aiErrorMessage(e), error: true }]);
        setChat((c) => [...c.filter((x) => !x.pending), ...replies]);
        setAiBusy(null);
        return;
      }
    }
    const replies: ChatItem[] = [];
    // A few slides at a time so a long deck doesn't hit the AI all at once.
    for (let k = 0; k < targets.length; k += 3) {
      const batch = await Promise.all(
        targets.slice(k, k + 3).map((n) =>
          runSlide(n, request, wording).catch((e) => ({ from: "ai" as const, text: `Slide ${n + 1}: ${aiErrorMessage(e)}`, error: true })),
        ),
      );
      replies.push(...batch);
    }
    setChat((c) => [...c.filter((x) => !x.pending), ...replies]);
    setAiBusy(null);
  };

  // The buttons under "I can't do that" replies.
  const limitAction = async (a: LimitAction) => {
    if (a === "transition") setPicker("transition");
    else if (a === "schedule") setScheduling(true);
    else if (a === "edit") setPanel("edit");
    else if (a === "duplicate" && doc) {
      apply((d) => d.duplicate(i), (m) => [...m.slice(0, i + 1), { ...m[i] }, ...m.slice(i + 1)], true);
      setSel(i + 1);
    } else if (a === "download") {
      await flush();
      const b = await doc?.save();
      if (b) downloadBytes(b, t.topic);
    }
  };

  // A new look for the whole deck from the request, built on the current one.
  const proposeLook = async (request: string): Promise<ChatItem[]> => {
    if (!doc) throw new Error("The slides are still loading.");
    const d = await chooseDesign(ai.run, { instructions: request, topic: t.topic, allowCustom: true, teamTheme: team.theme, current: { theme: themeId, design: t.design }, history: history().filter((h) => h.includes(": whole deck, ")) });
    if (!d) return [{ from: "ai", text: "I couldn't tell what look you want. Try naming colors or fonts." }];
    const choice: ThemeChoice = { theme: d.theme, design: d.custom ?? undefined };
    const plan = doc.plan(i, t.slides[i]?.minutes ?? 2, t.slides[i]?.kind ?? "idea");
    const preview = plan ? await buildDeck([plan], resolveTheme(choice.theme, choice.design), "none", t.topic) : null;
    const text = `New look for every slide: ${d.custom ? `Custom: ${d.custom.name}` : themes[d.theme].name}${d.reason ? `. ${d.reason.replace(/\.$/, "")}` : ""}${d.autoFixed ? ". Some text colors were adjusted to be easy to read" : ""}`;
    return [{ from: "ai", text, deckLook: { choice, preview, slide: i } }];
  };

  // "Add a video": the AI picks the slide(s) (with All slides) and finds up to
  // 3 checked videos for each; the manager picks one per slide.
  const findVideos = async (request: string, which: "slide" | "all"): Promise<ChatItem[]> => {
    if (!doc) throw new Error("The slides are still loading.");
    const targets = which === "all" ? Array.from({ length: doc.count }, (_, k) => k) : [i];
    const slides = targets.map((n) => ({
      index: n,
      title: doc.title(n),
      text: doc.textBoxes(n).map((b) => b.text).join(" / ").slice(0, 600),
      minutes: t.slides[n]?.minutes ?? 2,
      hasVideo: !!doc.video(n),
      hasSlot: doc.hasVideoSlot(n),
    }));
    const out = await ai.run("video", { request, topic: t.topic, scope: which, slides, rules });
    const paths = doc.slidePaths();
    const items: ChatItem[] = out.message ? [{ from: "ai", text: out.message.replace(/\.$/, "") + "." }] : [];
    for (const p of out.placements) {
      if (!p.options.length) {
        items.push({ from: "ai", text: `Slide ${p.index + 1}: I couldn't find a checked video for "${p.query}". Try other words, or ask for a shorter video.` });
      } else {
        items.push({
          from: "ai",
          text: `Slide ${p.index + 1}: pick a video`,
          videoPick: { path: paths[p.index], index: p.index, base: doc.slideXml(p.index), query: p.query, options: p.options },
        });
      }
    }
    if (!out.placements.length) items.push({ from: "ai", text: "I couldn't tell which slide should get a video. Pick a slide and ask again with This slide." });
    return items;
  };

  // Put the picked video on a copy of the slide. With no video spot on the
  // slide, the design AI rearranges it to make room. The result is a normal
  // suggestion to apply or dismiss.
  const pickVideo = async (k: number, option: VideoOption) => {
    const vp = chat[k]?.videoPick;
    if (!doc || !vp || vp.working || isOutdated(vp)) return;
    const mark = (patch: Partial<VideoPick>) =>
      setChat((cs) => cs.map((c, j) => (j === k && c.videoPick ? { ...c, videoPick: { ...c.videoPick, ...patch } } : c)));
    mark({ chosen: option.url, working: true });
    try {
      const src = await PptxDoc.load(await videoSource(option));
      const copy = await PptxDoc.load(await doc.save());
      const at = copy.slidePaths().indexOf(vp.path);
      const size = copy.describe(at);
      const box = copy.hasVideoSlot(at) ? undefined : { x: size.width * 0.52, y: size.height * 0.26, w: size.width * 0.43, h: size.width * 0.43 * 0.5625 };
      const id = copy.insertVideo(at, src, box);
      let ops: SlideOp[] = [];
      if (box) {
        const out = await ai.run("slide", {
          topic: t.topic,
          outline: Array.from({ length: copy.count }, (_, n) => copy.title(n)),
          index: at,
          rules,
          ...copy.describe(at),
          theme: themeInfo,
          history: history(),
          request: `A YouTube video (shape ${id}) was just put on the right side of this slide. Rearrange the slide so the video and all the text fit without overlapping and stay easy to read, for example text on the left and the video on the right, or the video under the title. Keep the video 16:9 and at least 300 pt wide. Don't delete or reword anything.`,
        });
        ops = out.ops;
        copy.applyOps(at, ops);
      }
      const summary = `Add "${option.title}"${box ? " and make room for it" : ""}`;
      const proposal: Proposal = { path: vp.path, index: at, base: vp.base, change: { kind: "video", src, box, ops }, summary, preview: await copy.save(), previewVideo: copy.video(at) };
      mark({ working: false });
      setChat((cs) => [...cs, { from: "ai", text: summary, proposal }]);
    } catch (e) {
      mark({ working: false, chosen: undefined });
      setChat((cs) => [...cs, { from: "ai", text: aiErrorMessage(e), error: true }]);
    }
  };

  const regenerate = "Rewrite this slide from scratch with fresh wording and a different angle. Keep its purpose and timing, and keep it fitting the deck's design.";

  const send = () => {
    const text = msg.trim();
    if (!text) return;
    setMsg("");
    ask(text, text, scope, "chat");
  };

  // A suggestion can be applied while its slide hasn't changed since it was made.
  const isOutdated = (p: { path: string; base: string }) => {
    if (!doc) return true;
    const at = doc.slidePaths().indexOf(p.path);
    return at < 0 || doc.slideXml(at) !== p.base;
  };

  const resolve = (k: number, accept: boolean) => {
    const item = chat[k];
    if (accept && item.proposal && doc) {
      const p = item.proposal;
      if (isOutdated(p)) return;
      const at = doc.slidePaths().indexOf(p.path);
      try {
        apply((d) => applyChange(d, at, p.change), (m) => m.map((s, n) => (n === at && p.change.kind !== "words" ? { ...s, custom: true } : s)), true);
      } catch (e) {
        setProblem(aiErrorMessage(e));
        return;
      }
    }
    setChat((cs) => cs.map((c, j) => (j === k ? { ...c, resolved: accept ? "accepted" : "rejected" } : c)));
  };

  const applyAll = () => {
    chat.forEach((c, k) => {
      if (c.proposal && !c.resolved && !isOutdated(c.proposal)) resolve(k, true);
    });
  };

  // ---------- deck settings ----------

  const pickTheme = (next: ThemeChoice) => {
    if (!doc || (next.theme === themeId && next.design === t.design)) return;
    // Warn only when AI-redesigned slides would lose their design.
    const replaced = t.slides.map((s, k) => (s.custom && doc.plan(k, s.minutes, s.kind) ? k + 1 : 0)).filter(Boolean);
    if (replaced.length) setThemeAsk({ choice: next, slides: replaced });
    else changeTheme(next);
  };

  const changeTheme = async (next: ThemeChoice) => {
    if (!doc || uploaded) return;
    setThemeAsk(null);
    setBusy("Changing the theme…");
    try {
      await flush();
      const rebuilt: number[] = [];
      for (let k = 0; k < doc.count; k++) {
        const plan = doc.plan(k, t.slides[k]?.minutes ?? 2, t.slides[k]?.kind ?? "idea");
        if (!plan) continue; // slides without their named text boxes keep their own design
        const one = await PptxDoc.load(await buildDeck([plan], resolveTheme(next.theme, next.design), "none", t.topic));
        await doc.graft(k, one);
        rebuilt.push(k);
      }
      await deck.commit();
      updateTraining(t.id, (x) => ({
        ...x,
        theme: next.theme,
        design: next.design,
        slides: summarize(doc, x.slides.map((s, k) => (rebuilt.includes(k) ? { ...s, custom: false } : s))),
      }));
    } catch (e) {
      setProblem(aiErrorMessage(e));
    }
    setBusy("");
  };

  const changeTransition = (next: TransitionId) => {
    apply((d) => d.setTransition(next), undefined, true);
    updateTraining(t.id, (x) => ({ ...x, transition: next }));
  };

  const doUpload = async () => {
    const f = upload;
    setUpload(null);
    if (!f) return;
    setBusy("Opening your file…");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const d = await PptxDoc.load(bytes); // checks it's a real presentation
      if (!d.count) throw new Error("That presentation has no slides.");
      await deck.replace(bytes);
      const per = Math.max(1, Math.round(t.minutes / d.count));
      updateTraining(t.id, (x) => ({
        ...x,
        source: "uploaded",
        theme: undefined,
        design: undefined,
        transition: d.transition(),
        slides: summarize(d, Array.from({ length: d.count }, () => ({ kind: "idea", title: "", bullets: [], notes: "", minutes: per }))),
      }));
      setSel(0);
      setChat([]);
    } catch (e) {
      setProblem(e instanceof Error && /zip|central directory|end of data/i.test(e.message) ? "That file isn't a .pptx PowerPoint file." : aiErrorMessage(e));
    }
    setBusy("");
  };

  const boxes = doc && count ? doc.textBoxes(i) : [];
  const video = doc && count ? doc.video(i) : null;
  const pending = chat.filter((c) => c.proposal && !c.resolved && !isOutdated(c.proposal)).length;
  return (
    <>
      {/* A new training stays on the creation bar until its discussion is scheduled. */}
      {t.status === "draft" && <CreationProgress at={scheduling ? 3 : 2} />}
      <PageHeader
        title={t.topic}
        titleAside={`${count} slides · about ${total} min`}
        back={{ href: "/manager/trainings/", label: "Trainings" }}
        meta={t.status === "draft" ? undefined : <TrainingSteps t={t} />}
      />

      {/* The tour, set apart from the deck's options. */}
      <div className="mx-auto mt-3 max-w-[1440px] px-4 sm:px-6">
        {bannerHidden ? (
          <button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand underline underline-offset-[3px]" onClick={() => setTouring(true)}>
            Show me how
          </button>
        ) : (
          <div className="flex items-center gap-3 rounded-xl bg-[#fef7e0] px-4 py-2 text-sm text-[#5c3c00]">
            <span className="flex-1">New to the editor? Take the 1-minute tour.</span>
            <button type="button" className="inline-flex min-h-9 items-center rounded-full bg-[#5c3c00] px-4 font-medium text-white hover:bg-[#3f2900]" onClick={() => setTouring(true)}>
              Show me how
            </button>
            <button
              type="button"
              aria-label="Hide the tour banner"
              title="Hide"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#f6e7b8]"
              onClick={() => {
                localStorage.setItem(BANNER_HIDDEN, "1");
                setBannerHidden(true);
              }}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        )}
      </div>

      {/* Deck options, one line. Labels sit above their controls. */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line px-4 py-3 sm:px-6 lg:flex-nowrap">
        <div className="flex flex-wrap items-center gap-2">
          {uploaded ? (
            <span className="text-sm text-muted">Your uploaded design · ask the AI to restyle any slide</span>
          ) : (
            <button type="button" className={btn.secondary} disabled={!!busy || !doc} onClick={() => setPicker("theme")}>
              Change theme
            </button>
          )}
          <button type="button" className={btn.secondary} disabled={!!busy || !doc} onClick={() => setPicker("transition")}>
            Change transition
          </button>
          {busy && <AiWait label={busy} seconds={5} className="self-center" />}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <button type="button" data-tour="upload" className={btn.secondary} onClick={() => fileInput.current?.click()}>
            <Icon name="upload" size={16} />
            Upload .pptx
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              setUpload(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className={btn.secondary}
            disabled={!deck.bytes}
            onClick={async () => {
              await flush();
              const b = await doc?.save();
              if (b) downloadBytes(b, t.topic);
            }}
          >
            <Icon name="download" size={16} />
            Download .pptx
          </button>
          {t.status === "draft" && (
            <button type="button" data-tour="schedule" className={btn.primary} onClick={() => setScheduling(true)}>
              Schedule discussion
            </button>
          )}
          {t.status === "published" && (
            <>
              <button type="button" className={btn.ghost} onClick={() => setScheduling(true)}>
                Change date
              </button>
              <button type="button" className={btn.primary} onClick={() => updateTraining(t.id, (x) => ({ ...x, status: "completed" }))}>
                Mark discussion done
              </button>
            </>
          )}
          {t.status === "completed" && !t.sharedWithTeam && (
            <button type="button" className={btn.primary} onClick={() => updateTraining(t.id, (x) => ({ ...x, sharedWithTeam: true }))}>
              Share with team
            </button>
          )}
          {t.status === "completed" && t.sharedWithTeam && (
            <button type="button" className={btn.ghost} onClick={() => updateTraining(t.id, (x) => ({ ...x, sharedWithTeam: false }))}>
              Stop sharing
            </button>
          )}
        </div>
      </div>
      {t.notice && (
        <p role="status" className="mx-auto flex max-w-[1440px] items-center gap-2 px-4 pt-2 text-sm text-warn sm:px-6">
          {t.notice}
          <button type="button" className={btn.ghost + " min-h-9 px-2"} onClick={() => updateTraining(t.id, (x) => ({ ...x, notice: undefined }))}>
            Dismiss
          </button>
        </p>
      )}
      {problem && (
        <p role="alert" className="mx-auto flex max-w-[1440px] items-center gap-2 px-4 pt-2 text-sm text-danger sm:px-6">
          {problem}
          <button type="button" className={btn.ghost + " min-h-9 px-2"} onClick={() => setProblem("")}>
            Dismiss
          </button>
        </p>
      )}

      <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-0 lg:grid-cols-[230px_minmax(0,1fr)_340px]">
        <aside aria-label="Slides" data-tour="slides" className="border-b border-line bg-surface lg:min-h-[calc(100vh-220px)] lg:border-b-0 lg:border-r">
          <div className="flex flex-col gap-1 border-b border-line px-4 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Slides</span>
              <AddSlideMenu
                open={addOpen}
                onOpenChange={setAddOpen}
                disabled={!doc || adding}
                busy={adding}
                onPick={(plan) => addSlide(plan)}
                onDuplicate={() => {
                  setAddOpen(false);
                  apply((d) => d.duplicate(i), (m) => [...m.slice(0, i + 1), { ...m[i] }, ...m.slice(i + 1)], true);
                  setSel(i + 1);
                }}
              />
            </div>
            <button
              type="button"
              className={btn.ghost + " -mx-2 justify-start px-2"}
              disabled={thinking || !doc}
              onClick={() => ask(regenerate, "Regenerate all slides", "all", "all")}
            >
              {aiBusy === "all" ? <Spinner size={16} /> : <Icon name="refresh" size={16} />}
              {aiBusy === "all" ? "Regenerating all…" : "Regenerate all slides"}
            </button>
            {aiBusy === "all" && <AiWait label={`Rewriting ${count} slides…`} seconds={estimate(count, true)} />}
          </div>
          <ol className="flex gap-2 overflow-x-auto p-2 lg:flex-col lg:gap-0 lg:p-0">
            {Array.from({ length: count }, (_, k) => {
              const s = t.slides[k];
              return (
                <li key={paths[k] ?? k} ref={sortable.itemRef(k)} className="flex flex-none items-center bg-surface pl-1 lg:border-b lg:border-line">
                  <DragHandle {...sortable.handleProps(k, s?.title ?? `Slide ${k + 1}`)} active={sortable.isActive(k)} />
                  <button
                    type="button"
                    onClick={() => setSel(k)}
                    aria-current={k === i ? "true" : undefined}
                    className={
                      "flex w-44 min-w-0 items-start gap-2.5 border-l-[3px] px-3 py-2.5 text-left lg:w-full lg:flex-1 " +
                      (k === i ? "border-brand bg-brand-wash" : "border-transparent hover:bg-subtle")
                    }
                  >
                    <span className="mt-0.5 w-4 text-right text-xs text-muted">{k + 1}</span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium">{s?.title ?? "…"}</span>
                      <span className="text-xs text-muted">{s?.minutes ?? 0} min</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <SortableAnnouncer text={sortable.announce} />
        </aside>

        <section aria-label="Selected slide" className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2">
            <span className="text-sm text-muted">
              Slide {count ? i + 1 : 0} of {count}
            </span>
            <div className="flex flex-wrap items-center">
              <button type="button" data-tour="regenerate" className={btn.ghost} disabled={thinking || !doc} onClick={() => ask(regenerate, `Regenerate slide ${i + 1}`, "slide", "one")}>
                {aiBusy === "one" ? <Spinner size={16} /> : <Icon name="refresh" size={16} />}
                {aiBusy === "one" ? "Regenerating…" : "Regenerate this slide"}
              </button>
              <button
                type="button"
                aria-label="Delete slide"
                title="Delete slide"
                className={btn.icon}
                disabled={count <= 1 || !doc}
                onClick={() => {
                  apply((d) => d.remove(i), (m) => m.filter((_, k) => k !== i), true);
                  setSel(Math.max(0, i - 1));
                }}
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          </div>
          {aiBusy === "one" && <AiWait label={`Rewriting slide ${i + 1}…`} seconds={estimate(1, true)} className="px-4 pt-3" />}

          <div className="flex flex-col gap-5 p-4 sm:p-6">
            <div className="relative mx-auto w-full max-w-3xl shadow-[0_2px_8px_rgba(16,38,47,0.12)]">
              <SlideRender bytes={deck.bytes} index={i} video={video} label={t.slides[i]?.title} />
            </div>
            {deck.error && (
              <p role="alert" className="mx-auto text-sm text-danger">
                {deck.error}
              </p>
            )}

          </div>
        </section>

        {/* One screen high and pinned under the app bar, so the prompt box and
            the slide's fields never scroll out of view. */}
        <aside aria-label="Revise or edit" className="p-3 lg:sticky lg:top-16 lg:h-[calc(100vh-var(--spacing)*16)] lg:self-start">
          {/* A raised card: rounded, blue outline and a shadow, so it sits above the page. */}
          <div className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-brand bg-surface shadow-[0_6px_20px_rgba(8,66,160,0.22),0_2px_6px_rgba(60,64,67,0.18)]">
          <div role="tablist" aria-label="Sidebar" className="flex bg-brand px-2 pt-1.5 text-white">
            {(
              [
                ["ai", "Revise with AI", "sparkle"],
                ["edit", "Edit slide", "edit"],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={panel === id}
                aria-controls={`panel-${id}`}
                data-tour={id === "edit" ? "edit" : undefined}
                onClick={() => setPanel(id)}
                className={
                  "flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-[3px] px-2 text-sm font-semibold " +
                  (panel === id ? "border-white text-white" : "border-transparent text-nav-muted hover:text-white")
                }
              >
                <Icon name={icon} size={16} />
                {label}
              </button>
            ))}
          </div>
          {panel === "edit" && (
            <div id="panel-edit" role="tabpanel" aria-labelledby="tab-edit" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              {doc &&
                boxes.map((b, k) => {
                  const role = b.name.startsWith("sp:") ? b.name.slice(3).split("@")[0] : "";
                  const label = boxLabels[role] ?? (b.name && !/^(TextBox|Text Placeholder|Title|Content Placeholder|Subtitle|Object)\s*\d*$/i.test(b.name) ? fieldLabel(b.name) : `Text box ${k + 1}`);
                  return (
                    <label key={b.id} className="flex flex-col gap-1.5 text-sm font-medium">
                      {label}
                      <textarea
                        rows={Math.min(6, Math.max(1, b.text.split("\n").length))}
                        value={b.text}
                        onChange={(e) => apply((d) => d.setText(i, b.id, e.target.value))}
                        className={inputCls + " py-2 font-normal"}
                      />
                    </label>
                  );
                })}
              {doc && (video || doc.hasVideoSlot(i)) && (
                <VideoLinkField key={`${paths[i]}|${video?.url ?? ""}`} current={video ? watchUrl(video.url) : ""} busy={videoAdding} onEmbed={embedVideo} />
              )}
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Minutes
                <MinutesInput
                  key={`${t.id}-${i}`}
                  value={t.slides[i]?.minutes ?? 1}
                  onChange={(n) => updateTraining(t.id, (x) => ({ ...x, slides: x.slides.map((s, k) => (k === i ? { ...s, minutes: n } : s)) }))}
                  className={inputCls + " font-normal"}
                />
              </label>
              {doc && (
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Speaker notes
                  <textarea rows={5} value={doc.notes(i)} onChange={(e) => apply((d) => d.setNotes(i, e.target.value))} className={inputCls + " py-2 font-normal"} />
                </label>
              )}
            </div>
          )}
          <div id="panel-ai" role="tabpanel" aria-labelledby="tab-ai" hidden={panel !== "ai"} className="flex min-h-0 flex-1 flex-col">
          <form
            data-tour="revise"
            className="flex flex-col gap-2 border-b border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <fieldset className="flex gap-4 text-sm">
              <legend className="sr-only">Change</legend>
              <label className="flex min-h-8 items-center gap-1.5">
                <input type="radio" name="scope" checked={scope === "slide"} onChange={() => setScope("slide")} className="h-4 w-4 accent-brand" />
                This slide
              </label>
              <label className="flex min-h-8 items-center gap-1.5">
                <input type="radio" name="scope" checked={scope === "all"} onChange={() => setScope("all")} className="h-4 w-4 accent-brand" />
                All slides
              </label>
            </fieldset>
            <div className="flex gap-2">
              <label className="sr-only" htmlFor="chat">
                Ask for a change
              </label>
              <input
                id="chat"
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                placeholder="e.g. Simplify wording"
                className={inputCls}
              />
              <button type="submit" aria-label="Send" className={btnSm.primary + " self-center px-2.5"} disabled={thinking || !msg.trim() || !doc}>
                <Icon name="send" size={16} />
              </button>
            </div>
          </form>
          {pending > 1 && (
            <div className="border-b border-line px-4 py-2">
              <button type="button" className={btnSm.primary} onClick={applyAll}>
                Apply all {pending}
              </button>
            </div>
          )}
          <div ref={chatBox} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 max-lg:max-h-[70vh]">
            {chat.length === 0 && (
              <p className="text-sm text-muted">
                Describe a change to {scope === "all" ? "every slide" : `slide ${i + 1}`}. You&apos;ll see each suggested edit before it&apos;s applied.
              </p>
            )}
            {chatOrder.map((k) => {
              const c = chat[k];
              if (c.from === "you")
                return (
                  <div key={k} data-from="you" className="max-w-[85%] self-end rounded-md bg-nav px-3 py-2 text-sm text-nav-text">
                    {c.text}
                  </div>
                );
              if (c.limit) {
                const action = c.limit.action;
                return (
                  <div key={k} role="status" className="flex flex-col items-start gap-2 rounded-md border border-line px-3 py-2 text-sm text-muted">
                    {c.text}
                    {action && (
                      <button type="button" className={btnSm.secondary} disabled={!doc || (action.id === "transition" && !!busy)} onClick={() => limitAction(action.id)}>
                        {action.label}
                      </button>
                    )}
                  </div>
                );
              }
              if (c.deckLook) {
                const look = c.deckLook;
                return (
                  <div key={k} className="flex flex-col gap-2 rounded-md border border-line bg-canvas p-3 text-sm">
                    <div className="font-medium">{c.text}</div>
                    <div className="grid grid-cols-2 gap-2 text-xs text-muted">
                      <figure className="m-0 flex flex-col gap-1">
                        <SlideRender bytes={deck.bytes} index={Math.min(look.slide, count - 1)} />
                        <figcaption>Now</figcaption>
                      </figure>
                      <figure className="m-0 flex flex-col gap-1">
                        <SlideRender bytes={look.preview} index={0} />
                        <figcaption>Suggested (slide {look.slide + 1})</figcaption>
                      </figure>
                    </div>
                    {c.resolved ? (
                      <div className="text-xs font-medium text-muted">{c.resolved === "accepted" ? "Applied to every slide" : "Dismissed"}</div>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className={btnSm.primary}
                          disabled={!!busy}
                          onClick={() => {
                            setChat((cs) => cs.map((x, j) => (j === k ? { ...x, resolved: "accepted" } : x)));
                            pickTheme(look.choice);
                          }}
                        >
                          Apply to all slides
                        </button>
                        <button type="button" className={btnSm.secondary} onClick={() => setChat((cs) => cs.map((x, j) => (j === k ? { ...x, resolved: "rejected" } : x)))}>
                          Dismiss
                        </button>
                      </div>
                    )}
                  </div>
                );
              }
              if (c.videoPick) {
                const vp = c.videoPick;
                const stale = isOutdated(vp);
                return (
                  <div key={k} className="flex flex-col gap-2 rounded-md border border-line bg-canvas p-3 text-sm">
                    <div className="font-medium">{c.text}</div>
                    <div className="text-xs text-muted">Searched for: {vp.query}</div>
                    <ul className="flex flex-col gap-2">
                      {vp.options.map((o) => {
                        const on = vp.chosen === o.url;
                        return (
                          <li key={o.url} className={"flex gap-2 rounded-md border p-2 " + (on ? "border-brand bg-brand-wash" : "border-line bg-surface")}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={o.thumbnail} alt="" className="h-[54px] w-24 flex-none rounded object-cover" />
                            <div className="flex min-w-0 flex-1 flex-col gap-1">
                              <span className="line-clamp-2 font-medium">{o.title}</span>
                              <span className="text-xs text-muted">{[o.channel, clock(o.seconds)].filter(Boolean).join(" · ")}</span>
                              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                {on && vp.working ? (
                                  <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                                    <Spinner /> Adding it to the slide…
                                  </span>
                                ) : (
                                  <button type="button" className={on ? btnSm.secondary : btnSm.primary} disabled={vp.working || stale} onClick={() => pickVideo(k, o)}>
                                    {on ? "Use this one again" : "Use this video"}
                                  </button>
                                )}
                                <a href={o.url} target="_blank" rel="noopener noreferrer" className="text-xs">
                                  Watch on YouTube
                                </a>
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {stale && <div className="text-xs font-medium text-muted">The slide changed after this search, so ask again to add a video.</div>}
                  </div>
                );
              }
              if (!c.proposal)
                return (
                  <div
                    key={k}
                    role={c.error ? "alert" : "status"}
                    className={"rounded-md border px-3 py-2 text-sm " + (c.error ? "border-[#f3c1bd] bg-[#fdf0ef] text-[#b42318]" : "border-line text-muted")}
                  >
                    {c.pending ? (
                      <span className="flex items-start gap-2.5">
                        <span className="mt-px text-brand">
                          <Spinner />
                        </span>
                        <span>
                          <span className="font-medium text-ink">{c.text}</span> Usually takes about {estimate(aiBusy === "all" || (aiBusy === "chat" && scope === "all") ? count : 1, aiBusy !== "chat")} seconds.
                        </span>
                      </span>
                    ) : (
                      c.text
                    )}
                  </div>
                );
              const outdated = !c.resolved && isOutdated(c.proposal);
              return (
                <div key={k} className="flex flex-col gap-2 rounded-md border border-line bg-canvas p-3 text-sm">
                  <div className="font-medium">
                    Slide {c.proposal.index + 1}: {c.text}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-muted">
                    <figure className="m-0 flex flex-col gap-1">
                      <SlideRender bytes={deck.bytes} index={Math.max(0, paths.indexOf(c.proposal.path))} />
                      <figcaption>Now</figcaption>
                    </figure>
                    <figure className="m-0 flex flex-col gap-1">
                      <SlideRender bytes={c.proposal.preview} index={c.proposal.index} video={c.proposal.previewVideo} />
                      <figcaption>Suggested</figcaption>
                    </figure>
                  </div>
                  {c.resolved ? (
                    <div className="text-xs font-medium text-muted">{c.resolved === "accepted" ? "Applied" : "Dismissed"}</div>
                  ) : outdated ? (
                    <div className="text-xs font-medium text-muted">The slide changed after this suggestion, so it can&apos;t be applied.</div>
                  ) : (
                    <div className="flex gap-2">
                      <button type="button" className={btnSm.primary} onClick={() => resolve(k, true)}>
                        Apply
                      </button>
                      <button type="button" className={btnSm.secondary} onClick={() => resolve(k, false)}>
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          </div>
          </div>
        </aside>
      </div>

      {picker === "theme" && doc && (
        <ThemePicker
          doc={doc}
          slides={t.slides}
          topic={t.topic}
          current={{ theme: themeId, design: t.design }}
          teamTheme={team.theme}
          onCancel={() => setPicker(null)}
          onApply={(th) => {
            setPicker(null);
            pickTheme(th);
          }}
        />
      )}
      {picker === "transition" && (
        <TransitionPicker
          bytes={deck.bytes}
          from={i}
          to={count > 1 ? (i + 1) % count : i}
          current={transition}
          themeDefault={uploaded ? null : look.transition}
          onCancel={() => setPicker(null)}
          onApply={(tr) => {
            setPicker(null);
            changeTransition(tr);
          }}
        />
      )}

      <ScheduleDialog
        open={scheduling}
        date={t.discussionDate}
        onCancel={() => setScheduling(false)}
        onSave={async (date) => {
          setScheduling(false);
          await flush();
          updateTraining(t.id, (x) => ({ ...x, discussionDate: date, status: date ? "published" : "draft" }));
          router.push("/manager/trainings/");
        }}
      />

      <Modal open={!!themeAsk} onClose={() => setThemeAsk(null)} title={`Change to the ${themeAsk ? choiceName(themeAsk.choice) : ""} theme?`}>
        <p className="text-base leading-relaxed text-muted">
          Your text stays. {themeAsk && themeAsk.slides.length === 1 ? "Slide" : "Slides"} {themeAsk?.slides.join(", ").replace(/, (\d+)$/, " and $1")}{" "}
          {themeAsk && themeAsk.slides.length === 1 ? "has" : "have"} design changes that will be replaced with the new theme&apos;s design.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.secondary} onClick={() => setThemeAsk(null)} autoFocus>
            Cancel
          </button>
          <button type="button" className={btn.primary} onClick={() => themeAsk && changeTheme(themeAsk.choice)}>
            Change theme
          </button>
        </div>
      </Modal>

      <Modal open={!!upload} onClose={() => setUpload(null)} title="Use your own PowerPoint?">
        <p className="text-base leading-relaxed text-muted">
          &ldquo;{upload?.name}&rdquo; will replace this training&apos;s slides. Everything in your file is kept as is,
          including transitions, animations and pictures. You can still edit text, reorder slides and ask the AI to
          restyle any slide.
        </p>
        <p className="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-3 text-base font-medium text-danger">
          <Icon name="trash" size={18} />
          The current slides will be permanently replaced.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.secondary} onClick={() => setUpload(null)} autoFocus>
            Cancel
          </button>
          <button type="button" className={btn.danger} onClick={doUpload}>
            Replace slides
          </button>
        </div>
      </Modal>

      <Tour stops={tourStops} open={touring} onClose={endTour} />
    </>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// The next time this month and day comes around (today counts), as yyyy-mm-dd.
function nextDate(month: number, day: number) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let year = now.getFullYear();
  const fit = (y: number) => Math.min(day, new Date(y, month, 0).getDate());
  if (new Date(year, month - 1, fit(year)) < today) year += 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(fit(year)).padStart(2, "0")}`;
}

// Pick a discussion date (month and day; the year is the next one that date
// comes around), or leave the training unscheduled (it stays a draft).
function ScheduleDialog({ open, date, onCancel, onSave }: { open: boolean; date?: string; onCancel: () => void; onSave: (date: string | undefined) => void }) {
  const [choice, setChoice] = useState<"date" | "later" | null>(null);
  const [month, setMonth] = useState(0); // 1-12, 0 = not picked
  const [day, setDay] = useState(0);
  useEffect(() => {
    if (open) {
      setChoice(null);
      setMonth(date ? Number(date.slice(5, 7)) : 0);
      setDay(date ? Number(date.slice(8, 10)) : 0);
    }
  }, [open, date]);
  const value = month && day ? nextDate(month, day) : "";
  const days = month ? new Date(2028, month, 0).getDate() : 31; // 2028 is a leap year, so Feb 29 is offered
  const ready = choice === "later" || (choice === "date" && !!value);
  const select = inputCls + " w-auto font-normal";
  return (
    <Modal open={open} onClose={onCancel} title="Schedule discussion">
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">When</legend>
        <div className="flex items-start gap-3 rounded-xl bg-surface p-4">
          <input id="when-date" type="radio" name="when" checked={choice === "date"} onChange={() => setChoice("date")} className="mt-1 h-5 w-5 accent-[#0842a0]" />
          <div className="flex flex-1 flex-col gap-2">
            <label htmlFor="when-date" className="cursor-pointer text-base font-medium">
              Pick a date
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="when-month">
                Month
                <select
                  id="when-month"
                  value={month}
                  onChange={(e) => {
                    setMonth(Number(e.target.value));
                    setChoice("date");
                  }}
                  className={select}
                >
                  <option value={0} disabled>
                    Month
                  </option>
                  {MONTHS.map((m, k) => (
                    <option key={m} value={k + 1}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium" htmlFor="when-day">
                Day
                <select
                  id="when-day"
                  value={day}
                  onChange={(e) => {
                    setDay(Number(e.target.value));
                    setChoice("date");
                  }}
                  className={select}
                >
                  <option value={0} disabled>
                    Day
                  </option>
                  {Array.from({ length: days }, (_, k) => (
                    <option key={k + 1} value={k + 1}>
                      {k + 1}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {value && (
              <span className="text-sm text-muted" aria-live="polite">
                {new Date(value + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
              </span>
            )}
          </div>
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface p-4">
          <input type="radio" name="when" checked={choice === "later"} onChange={() => setChoice("later")} className="mt-1 h-5 w-5 accent-[#0842a0]" />
          <span className="flex flex-col gap-1">
            <span className="text-base font-medium">Leave unscheduled for now</span>
            <span className="text-sm text-muted">It stays a draft. You can schedule it any time.</span>
          </span>
        </label>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={btn.primary} disabled={!ready} onClick={() => onSave(choice === "date" ? value : undefined)}>
          Save Presentation
        </button>
      </div>
    </Modal>
  );
}

// A theme, plus the AI's custom colors and fonts when the deck has them.
type ThemeChoice = { theme: ThemeId; design?: CustomDesign };
const choiceName = (c: ThemeChoice) => (c.design ? c.design.name : themes[c.theme].name);

// Each theme shown on the deck's first two slides, then Apply. A deck with a
// custom design lists it first, so the manager can go back to it.
function ThemePicker({
  doc,
  slides,
  topic,
  current,
  teamTheme,
  onCancel,
  onApply,
}: {
  doc: PptxDoc;
  slides: Slide[];
  topic: string;
  current: ThemeChoice;
  teamTheme: ThemeId;
  onCancel: () => void;
  onApply: (t: ThemeChoice) => void;
}) {
  // Keep the custom design on offer even after switching away in this dialog.
  const [custom] = useState(current.design ? current : null);
  const options: (ThemeChoice & { key: string })[] = [
    ...(custom ? [{ ...custom, key: "custom" }] : []),
    ...themeList.map((th) => ({ theme: th.id, key: th.id })),
  ];
  const keyOf = (c: ThemeChoice) => (c.design ? "custom" : c.theme);
  const [chosen, setChosen] = useState(keyOf(current));
  const [samples, setSamples] = useState<Record<string, Uint8Array>>({});
  useEffect(() => {
    let live = true;
    // The first two slides that can be redrawn (generated slides with named text boxes).
    const plans = slides
      .map((s, k) => doc.plan(k, s.minutes, s.kind))
      .filter((p): p is NonNullable<typeof p> => !!p)
      .slice(0, 2);
    (async () => {
      for (const o of options) {
        const bytes = await buildDeck(plans, resolveTheme(o.theme, o.design), "none", topic);
        if (!live) return;
        setSamples((m) => ({ ...m, [o.key]: bytes }));
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, slides, topic]);

  return (
    <Modal open onClose={onCancel} title="Change theme" wide>
      <div role="radiogroup" aria-label="Themes" className="grid max-h-[65vh] gap-3 overflow-y-auto p-1 sm:grid-cols-2">
        {options.map((o) => {
          const on = chosen === o.key;
          return (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setChosen(o.key)}
              className={"flex flex-col gap-2 rounded-2xl p-3 text-left " + (on ? "bg-brand-wash outline outline-[3px] outline-brand" : "bg-surface hover:bg-subtle")}
            >
              <span className="flex flex-wrap items-baseline gap-2 text-base font-medium">
                {o.design ? `Custom: ${o.design.name}` : themes[o.theme].name}
                {o.key === keyOf(current) && <span className="text-sm font-normal text-muted">Current</span>}
                {o.design && <span className="text-sm font-normal text-muted">Made by the AI</span>}
                {!o.design && o.theme === teamTheme && <span className="text-sm font-normal text-muted">Team default</span>}
              </span>
              <span className="grid grid-cols-2 gap-2">
                <SlideRender bytes={samples[o.key] ?? null} index={0} />
                <SlideRender bytes={samples[o.key] ?? null} index={1} />
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={btn.primary}
          disabled={chosen === keyOf(current)}
          onClick={() => {
            const o = options.find((x) => x.key === chosen);
            if (o) onApply({ theme: o.theme, design: o.design });
          }}
        >
          Apply
        </button>
      </div>
    </Modal>
  );
}

const transitionAnim: Record<TransitionId, string> = {
  fade: "tr-fade .7s ease both",
  wipe: "tr-wipe .7s ease both",
  push: "tr-push-in .6s ease both",
  cover: "tr-cover .6s ease both",
  split: "tr-split .7s ease both",
  zoom: "tr-zoom .6s ease both",
  none: "none",
};

// A list of transitions with one big preview that loops the selected one
// from the current slide to the next, then Apply.
function TransitionPicker({
  bytes,
  from,
  to,
  current,
  themeDefault,
  onCancel,
  onApply,
}: {
  bytes: Uint8Array | null;
  from: number;
  to: number;
  current: TransitionId | "original";
  themeDefault: TransitionId | null;
  onCancel: () => void;
  onApply: (t: TransitionId) => void;
}) {
  const [chosen, setChosen] = useState<TransitionId | "original">(current);
  const [loop, setLoop] = useState(0);
  useEffect(() => {
    setLoop((n) => n + 1);
    const timer = setInterval(() => setLoop((n) => n + 1), 2200);
    return () => clearInterval(timer);
  }, [chosen]);
  const kind = chosen === "original" ? null : chosen;
  const options: { id: TransitionId | "original"; name: string }[] = [
    ...(current === "original" ? [{ id: "original" as const, name: "Keep the file's own" }] : []),
    ...transitionList,
  ];

  return (
    <Modal open onClose={onCancel} title="Change transition" wide>
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <div role="radiogroup" aria-label="Transitions" className="flex flex-col gap-1">
          {options.map((x) => {
            const on = chosen === x.id;
            return (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setChosen(x.id)}
                className={"flex min-h-11 flex-col justify-center rounded-xl px-3 py-1.5 text-left text-base " + (on ? "bg-brand-soft font-medium text-brand-ink" : "hover:bg-subtle")}
              >
                {x.name}
                {(x.id === current || x.id === themeDefault) && (
                  <span className="text-xs font-normal text-muted">
                    {[x.id === current ? "Current" : "", x.id === themeDefault ? "Theme default" : ""].filter(Boolean).join(" · ")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2">
          <div className="relative overflow-hidden bg-black shadow-[0_2px_8px_rgba(16,38,47,0.12)]" style={{ aspectRatio: "16 / 9" }}>
            {kind && kind !== "none" ? (
              <div key={loop} aria-hidden="true" className="absolute inset-0">
                <div className="absolute inset-0" style={{ animation: kind === "push" ? "tr-push-out .6s ease .6s both" : undefined }}>
                  <SlideRender bytes={bytes} index={from} />
                </div>
                <div className="absolute inset-0" style={{ animation: transitionAnim[kind].replace(" ease", " ease .6s") }}>
                  <SlideRender bytes={bytes} index={to} />
                </div>
              </div>
            ) : (
              <div className="absolute inset-0">
                <SlideRender bytes={bytes} index={kind === "none" && loop % 2 ? to : from} />
              </div>
            )}
          </div>
          <p className="text-sm text-muted" aria-live="polite">
            {kind === null
              ? "Your file's own transitions can't be previewed here. Download the .pptx to see them."
              : kind === "none"
                ? "No transition: slides change instantly."
                : `${transitionList.find((x) => x.id === kind)?.name}, from slide ${from + 1} to slide ${to + 1}. Plays on a loop.`}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={btn.primary} disabled={chosen === current || chosen === "original"} onClick={() => chosen !== "original" && onApply(chosen)}>
          Apply
        </button>
      </div>
    </Modal>
  );
}

/** "https://www.youtube.com/embed/ID" back to the link people copy. */
function watchUrl(url: string) {
  const id = url.match(/embed\/([\w-]{11})/)?.[1];
  return id ? `https://www.youtube.com/watch?v=${id}` : url;
}

// The video on this slide as a link you can paste over; Embed puts it in.
function VideoLinkField({ current, busy, onEmbed }: { current: string; busy: boolean; onEmbed: (url: string) => Promise<string> }) {
  const [url, setUrl] = useState(current);
  const [error, setError] = useState("");
  const changed = url.trim() !== current;
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!changed) return;
        setError(await onEmbed(url.trim()));
      }}
    >
      <label htmlFor="video-url" className="text-sm font-medium">
        Video link
      </label>
      <span className="flex gap-2">
        <input
          id="video-url"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-invalid={!!error}
          aria-describedby={error ? "video-url-error" : undefined}
          className={inputCls + " min-w-0 flex-1"}
        />
        <button type="submit" className={btnSm.primary + " self-center"} disabled={!url.trim() || !changed || busy}>
          {busy && <Spinner size={14} />}
          {busy ? "Embedding…" : current ? "Update" : "Embed"}
        </button>
      </span>
      {error && (
        <span id="video-url-error" role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
    </form>
  );
}

const slideTemplates: { label: string; plan: DeckSlide }[] = [
  { label: "Title and bullets", plan: { layout: "bullets", kind: "idea", title: "New slide", bullets: ["First point", "Second point"], notes: "", minutes: 2 } },
  {
    label: "Two columns",
   
    plan: { layout: "cols", kind: "idea", title: "Compare", left: { heading: "Before", bullets: ["A point"] }, right: { heading: "After", bullets: ["A point"] }, notes: "", minutes: 2 },
  },
  { label: "Big statement", plan: { layout: "statement", kind: "idea", title: "One idea to remember", notes: "", minutes: 1 } },
  { label: "Discussion question", plan: { layout: "question", kind: "discussion", title: "What would you do here?", kicker: "Talk it over", notes: "", minutes: 3 } },
  { label: "Video", plan: { layout: "video", kind: "video", title: "Watch and discuss", slotHint: "Paste a YouTube link in Edit slide.", notes: "", minutes: 3 } },
];

// The + button: add a slide from a template (or a copy of this one) after the current slide.
function AddSlideMenu({
  open,
  onOpenChange,
  disabled,
  busy,
  onPick,
  onDuplicate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled: boolean;
  busy: boolean;
  onPick: (plan: DeckSlide) => void;
  onDuplicate: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onOpenChange]);
  const tile = "flex flex-col items-center gap-1 rounded-md p-1.5 text-center hover:bg-subtle";
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label="Add a slide"
        title="Add a slide"
        aria-expanded={open}
        aria-controls="add-slide-menu"
        disabled={disabled}
        onClick={() => onOpenChange(!open)}
        className={btn.icon}
      >
        {busy ? <Spinner size={16} /> : <Icon name="plus" size={16} />}
      </button>
      {open && (
        <div id="add-slide-menu" className="absolute right-0 top-full z-20 mt-1 w-72 rounded-xl border border-line bg-field p-2 shadow-[0_6px_20px_rgba(60,64,67,0.25)] lg:left-0 lg:right-auto">
          <span className="block px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-muted">Add after this slide</span>
          <div className="grid grid-cols-2 gap-1.5">
            {slideTemplates.map((tpl) => (
              <button key={tpl.label} type="button" className={tile} onClick={() => onPick(tpl.plan)}>
                <LayoutThumb layout={tpl.plan.layout} />
                <span className="text-xs font-medium">{tpl.label}</span>
              </button>
            ))}
            <button type="button" className={tile} onClick={onDuplicate}>
              <LayoutThumb layout="copy" />
              <span className="text-xs font-medium">Copy of this slide</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// A tiny wireframe of a slide layout, like PowerPoint's layout gallery.
function LayoutThumb({ layout }: { layout: DeckSlide["layout"] | "copy" }) {
  const bar = (x: number, y: number, w: number, h = 3, strong = false) => <rect x={x} y={y} width={w} height={h} rx={1} className={strong ? "fill-ink/70" : "fill-ink/25"} />;
  const parts: Record<string, ReactNode> = {
    bullets: (
      <>
        {bar(8, 8, 44, 5, true)}
        {[19, 26, 33].map((y) => (
          <g key={y}>
            <circle cx={10} cy={y + 1.5} r={1.5} className="fill-ink/40" />
            {bar(14, y, y === 33 ? 30 : 46)}
          </g>
        ))}
      </>
    ),
    cols: (
      <>
        {bar(8, 7, 40, 5, true)}
        <rect x={8} y={16} width={30} height={22} rx={2} className="fill-brand-soft" />
        <rect x={42} y={16} width={30} height={22} rx={2} className="fill-brand-soft" />
        {bar(11, 20, 18, 3, true)}
        {bar(45, 20, 18, 3, true)}
        {bar(11, 27, 22)}
        {bar(45, 27, 22)}
      </>
    ),
    statement: (
      <>
        <rect x={34} y={14} width={12} height={2} className="fill-accent" />
        {bar(16, 20, 48, 5, true)}
        {bar(24, 28, 32, 5, true)}
      </>
    ),
    question: (
      <>
        {bar(8, 12, 16, 2)}
        {bar(8, 17, 40, 5, true)}
        {bar(8, 25, 28, 5, true)}
        <text x={58} y={38} fontSize={30} fontWeight={700} className="fill-accent/40">
          ?
        </text>
      </>
    ),
    video: (
      <>
        {bar(8, 6, 36, 5, true)}
        <rect x={8} y={14} width={44} height={25} rx={2} className="fill-ink/70" />
        <path d="M27 21.5v10l8-5z" className="fill-white" />
      </>
    ),
    copy: (
      <>
        <rect x={18} y={6} width={50} height={28} rx={2} className="fill-canvas stroke-ink/40" strokeWidth={1} />
        <rect x={12} y={12} width={50} height={28} rx={2} className="fill-canvas stroke-ink/60" strokeWidth={1} />
        {bar(16, 17, 28, 4, true)}
        {bar(16, 25, 38)}
        {bar(16, 31, 30)}
      </>
    ),
  };
  return (
    <svg viewBox="0 0 80 45" aria-hidden="true" className={"w-full rounded " + (layout === "copy" ? "" : "border border-line-strong bg-canvas")}>
      {parts[layout]}
    </svg>
  );
}
