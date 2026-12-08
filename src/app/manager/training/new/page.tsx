"use client";

import Link from "next/link";
import { Suspense, useEffect, useId, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useStore } from "@/lib/store";
import { contentOptions, formatDate, suggestSubtopics, topicSuggestions, videoLimit, videosAsked, weeklySummaries, type ContentId, type TrainingSetup } from "@/lib/data";
import { activeRules, aiErrorMessage, toDeckSlide, useAI } from "@/lib/ai";
import { chooseDesign, describeDesign, type Design } from "@/lib/design";
import { buildDeck } from "@/lib/deck";
import { putDeck, summarize } from "@/lib/deckStore";
import { PptxDoc } from "@/lib/pptxDoc";
import { contrastProblems, motifIds, motifs, paletteKeys, resolveTheme, themeList, themes, type CustomDesign, type MotifId, type PaletteKey, type ThemeId } from "@/lib/themes";
import { btn, inputCls, MinutesInput, Modal, PageBody, PageHeader, Panel } from "@/components/ui";
import { CreationProgress } from "@/components/CreationProgress";
import { Tour, type TourStop } from "@/components/Tour";
import { useLeaveIntercept } from "@/components/autosave";
import { Icon } from "@/components/Icon";
import { useFlip } from "@/lib/useFlip";
import { AiWait, Spinner } from "@/components/AiWait";
import { AiRulesDialog } from "@/components/AiRules";
import { DragHandle, moved, SortableAnnouncer, useSortable } from "@/components/Sortable";

type Sub = { id: string; title: string; minutes: number };

let subSeq = 0;
const withIds = (list: { title: string; minutes: number }[]): Sub[] =>
  list.map((s) => ({ ...s, id: `s${++subSeq}` }));

const steps = [
  { label: "Topic", hint: "What the team needs" },
  { label: "Length", hint: "How long to discuss" },
  { label: "Slide contents", hint: "What to include" },
  { label: "Subtopics", hint: "Outline and timing" },
  { label: "Instructions", hint: "Anything the AI should know" },
  { label: "Generate", hint: "Review and create" },
];

const TOUR_SEEN = "samepage-wizard-tour-seen";
const BANNER_HIDDEN = "samepage-wizard-tour-banner-hidden";
// Shown on the first visit. Stops whose target isn't on the page are skipped.
const tourStops: TourStop[] = [
  {
    target: "progress",
    text: "Making a training takes four stages: you design it, the AI writes the slides, you revise them, then you pick a date. This bar shows where you are.",
  },
  {
    target: "need",
    text: "The AI has already read your team's latest anonymous summary, so there's no need to check Overview first. Here's what it says the team needs most.",
  },
  { target: "topics", text: "These topics are ranked by that need and your Team Goals ratings. Pick one, edit it, or write your own." },
  {
    target: "steps",
    text: "On each step the AI suggests and you decide: length, slide contents, the outline and any instructions. Nothing is written until you hit Generate.",
  },
  { target: "save-draft", text: "Need to step away? Save as draft and pick up where you left off from the Trainings tab." },
];

export default function NewTrainingPage() {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading…</p>}>
      <WhenLoaded />
    </Suspense>
  );
}

// A saved draft is read from the browser's storage, so wait for it before
// filling in the wizard.
function WhenLoaded() {
  const { loaded } = useStore();
  const draft = useSearchParams().get("draft");
  if (!loaded && draft) return <p className="p-8 text-muted">Loading…</p>;
  return <NewTraining />;
}

function NewTraining() {
  const router = useRouter();
  const draftParam = useSearchParams().get("draft");
  const { update, goals, team, weekSummary, setups } = useStore();
  // A saved draft to pick up from, if the page was opened from the Trainings tab.
  const [draftId, setDraftId] = useState<string | null>(draftParam);
  const restored = draftParam ? setups.find((x) => x.id === draftParam) ?? null : null;
  // This week's summary once enough people have answered, else last week's.
  const teamSummary = weekSummary ?? weeklySummaries[0];
  const rules = activeRules(team.rules);
  const [topicAsk, setTopicAsk] = useState(restored?.topicAsk ?? ""); // "Suggest topics about…"
  const [outlineAsk, setOutlineAsk] = useState(""); // "Change the outline…"
  const [instructions, setInstructions] = useState(restored?.instructions ?? "");
  const [useSurvey, setUseSurvey] = useState(restored?.useSurvey ?? true);
  const [allowCustom, setAllowCustom] = useState(restored?.allowCustom ?? true); // "Let the AI create a new theme"
  const [design, setDesign] = useState<Design | null>(null); // null: the team's default theme
  const [designFor, setDesignFor] = useState<string | null>(null); // instructions + toggle the design was picked for
  const [designState, setDesignState] = useState<"idle" | "loading" | "failed">("idle");
  const [designError, setDesignError] = useState("");
  // Earlier design requests and what came of them, sent with each new one.
  const [rulesOpen, setRulesOpen] = useState(false); // AI rules dialog, so editing them keeps your place here
  const [designLog, setDesignLog] = useState<string[]>([]);
  const [aiDesign, setAiDesign] = useState<Design | null>(null); // the AI's latest custom design, kept pickable on Review
  const [videoCount, setVideoCount] = useState<number | null>(restored?.videoCount ?? null); // set on Review; null: from contents and instructions
  const [topicBusy, setTopicBusy] = useState(false);
  const [topicError, setTopicError] = useState("");
  const ai = useAI();
  const [step, setStep] = useState(restored?.step ?? 0);
  const [picked, setPicked] = useState(restored?.picked ?? 0); // index into topics, or -1 for custom
  const [topics, setTopics] = useState<{ title: string; why: string }[]>(restored?.topics ?? []);
  const [topicsState, setTopicsState] = useState<"loading" | "ready" | "failed">(restored?.topics.length ? "ready" : "loading");
  const [topicsError, setTopicsError] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [custom, setCustom] = useState(restored?.custom ?? "");
  const [minutes, setMinutes] = useState(restored?.minutes ?? 10);
  const [contents, setContents] = useState<ContentId[]>(restored?.contents ?? ["intro", "idea", "discussion", "scenario", "video", "wrap-up"]);
  // Subtopics keep their own undo history. Typing in one field counts as one step.
  const [hist, setHist] = useState<{ past: Sub[][]; present: Sub[] | null; future: Sub[][]; last: string | null }>(() => ({
    past: [],
    present: restored?.subtopics ? withIds(restored.subtopics) : null,
    future: [],
    last: null,
  }));
  const subs = hist.present;
  const resetSubs = (v: Sub[] | null) => setHist({ past: [], present: v, future: [], last: null });
  const changeSubs = (fn: (cur: Sub[]) => Sub[], key: string | null = null) =>
    setHist((h) => {
      const cur = h.present ?? [];
      const next = fn(cur);
      const merge = key !== null && key === h.last;
      return { past: merge ? h.past : [...h.past, cur], present: next, future: [], last: key };
    });
  const undo = () =>
    setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present ?? [], ...h.future], last: null } : h));
  const redo = () =>
    setHist((h) => (h.future.length ? { past: [...h.past, h.present ?? []], present: h.future[0], future: h.future.slice(1), last: null } : h));
  const [subsFor, setSubsFor] = useState(restored?.subsFor ?? ""); // topic + length the subtopics were planned for
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsError, setSubsError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const topic = picked === -1 ? custom.trim() : topics[picked]?.title ?? "";
  // Videos: 1 by default, what the instructions ask for, at most 1 per 2 minutes.
  const maxVideos = videoLimit(minutes);
  const asked = videosAsked(instructions);
  const wantsVideo = videoCount !== null ? videoCount > 0 : contents.includes("video") || asked !== null;
  const plannedVideos = !wantsVideo ? 0 : Math.min(videoCount ?? asked ?? 1, maxVideos);
  const subtopics = subs ?? [];
  const register = useFlip(subtopics.map((s) => s.id));
  const totalMin = subtopics.reduce((a, s) => a + s.minutes, 0);
  const sortable = useSortable(subtopics.length, (from, to) =>
    changeSubs((cur) => moved(cur, from, to), `move:${subtopics[from]?.id}`),
  );

  const loadTopics = async (request = "") => {
    setTopicsState("loading");
    setTopicsError("");
    try {
      const { topics: list } = await ai.run("topics", {
        request,
        rules,
        summary: teamSummary,
        goals: goals
          .filter((g) => !g.archived)
          .map((g) => ({ title: g.title, kind: g.kind, recentRatings: g.history.slice(-4) })),
      });
      if (!list.length) throw new Error("The AI didn't suggest any topics.");
      setTopics(list);
      setPicked(0);
      setTopicsState("ready");
    } catch (e) {
      setTopics(topicSuggestions.map((t) => ({ ...t })));
      setTopicsError(aiErrorMessage(e));
      setTopicsState("failed");
    }
  };

  useEffect(() => {
    if (!restored?.topics.length) loadTopics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save as draft: everything chosen so far, so the wizard opens here again.
  const setup = (): Omit<TrainingSetup, "id" | "savedAt"> => ({
    step,
    topics,
    picked,
    custom,
    topicAsk,
    minutes,
    contents,
    subtopics: subs,
    subsFor,
    instructions,
    useSurvey,
    allowCustom,
    videoCount,
  });
  // The saved version, to tell whether anything changed since.
  const snapshot = JSON.stringify({ ...setup(), subtopics: subs?.map(({ title, minutes }) => ({ title, minutes })) ?? null });
  const [savedSnap, setSavedSnap] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(restored?.savedAt ?? null);
  useEffect(() => {
    // A restored draft starts out saved, once its state has settled.
    if (restored && savedSnap === null) setSavedSnap(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Worth keeping once the manager has done more than look at the suggestions.
  const started = step > 0 || picked !== 0 || custom.trim() !== "" || topicAsk.trim() !== "";
  const unsaved = started && snapshot !== savedSnap && !generating && !uploading;

  const saveDraft = () => {
    const id = draftId ?? `d${Date.now()}`;
    const at = new Date().toISOString();
    const entry: TrainingSetup = { id, savedAt: at, ...setup() };
    update((st) => ({ ...st, setups: [entry, ...st.setups.filter((x) => x.id !== id)] }));
    setDraftId(id);
    setSavedSnap(snapshot);
    setSavedAt(at);
    // Keep the draft's address, so a refresh opens it again.
    if (!draftId) router.replace(`/manager/training/new/?draft=${id}`, { scroll: false });
  };
  // Once slides exist, the training itself is the draft.
  const dropDraft = () => {
    if (draftId) update((st) => ({ ...st, setups: st.setups.filter((x) => x.id !== draftId) }));
  };
  const leave = useLeaveIntercept(unsaved);

  const [touring, setTouring] = useState(false);
  const [bannerHidden, setBannerHidden] = useState(true);
  useEffect(() => setBannerHidden(!!localStorage.getItem(BANNER_HIDDEN)), []);
  // The tour starts by itself the first time a manager starts a training,
  // once the suggested topics are on the page (and any passcode is entered).
  const topicsShown = topicsState !== "loading";
  useEffect(() => {
    if (topicsShown && step === 0 && !restored && !localStorage.getItem(TOUR_SEEN)) setTouring(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicsShown]);
  const endTour = () => {
    localStorage.setItem(TOUR_SEEN, "1");
    setTouring(false);
  };

  const planSubtopics = async (request = "") => {
    const key = `${topic}|${minutes}`;
    if (subs && subsFor === key && !request) return;
    setSubsFor(key);
    resetSubs(null);
    setSubsLoading(true);
    setSubsError("");
    try {
      const { subtopics: list } = await ai.run("subtopics", {
        topic,
        minutes,
        contents,
        summary: teamSummary,
        request: request ? `${request}\nCurrent outline: ${subtopics.map((x) => `${x.title} (${x.minutes} min)`).join("; ")}` : "",
        rules,
      });
      resetSubs(withIds(list.map((s) => ({ title: s.title, minutes: Math.max(1, Math.round(s.minutes)) }))));
    } catch (e) {
      resetSubs(withIds(suggestSubtopics(topic, minutes)));
      setSubsError(aiErrorMessage(e));
    } finally {
      setSubsLoading(false);
    }
  };

  // Ask the AI for a design (see src/lib/design.ts). From the Instructions box
  // it starts fresh; from "Ask AI to Change" it changes the design shown now.
  // Either way it gets the earlier requests and what came of them.
  const pickDesign = async (text: string, from: "instructions" | "ask") => {
    if (!text) {
      setDesign(null);
      setDesignState("idle");
      return;
    }
    setDesignState("loading");
    setDesignError("");
    try {
      const next = await chooseDesign(ai.run, {
        instructions: text,
        topic,
        allowCustom,
        teamTheme: team.theme,
        history: designLog,
        ...(from === "ask" ? { current: { theme: design?.theme ?? team.theme, design: design?.custom ?? undefined } } : {}),
      });
      setDesign(next);
      if (next?.custom) setAiDesign(next);
      setDesignLog((log) => [
        ...log,
        `${from === "ask" ? "Asked" : "Instructions"}: "${text.slice(0, 300)}" → ${next ? `${describeDesign(next.theme, next.custom)}${next.reason ? `. You said: ${next.reason}` : ""}` : "no look asked for, so the team default"}`,
      ]);
      setDesignState("idle");
    } catch (e) {
      if (from === "instructions") setDesign(null);
      setDesignError(aiErrorMessage(e));
      setDesignState("failed");
    }
  };

  // A design change made by hand on Review; the AI hears about it next time.
  const setDesignByHand = (next: Design | null) => {
    setDesign(next);
    setDesignLog((log) => [...log, `The manager changed it by hand to ${next ? describeDesign(next.theme, next.custom) : `the team default (${team.theme})`}`]);
  };

  // "Ask AI to Change" on the topic: the topics job, focused on this one.
  const reviseTopic = async (ask: string) => {
    setTopicBusy(true);
    setTopicError("");
    try {
      const { topics: list } = await ai.run("topics", {
        request: `Change this training topic: "${topic}". The change: ${ask}. Put the changed topic first.`,
        rules,
        summary: teamSummary,
        goals: goals.filter((g) => !g.archived).map((g) => ({ title: g.title, kind: g.kind, recentRatings: g.history.slice(-4) })),
      });
      if (!list.length) throw new Error("The AI didn't suggest a topic.");
      setTopicText(list[0].title);
    } catch (e) {
      setTopicError(aiErrorMessage(e));
    } finally {
      setTopicBusy(false);
    }
  };

  const setTopicText = (v: string) => {
    if (picked === -1) setCustom(v);
    else setTopics((all) => all.map((x, j) => (j === picked ? { ...x, title: v } : x)));
  };

  const designKey = `${instructions.trim()}|${allowCustom}`;

  const goTo = (n: number) => {
    if (n === 3) planSubtopics();
    if (n === 5 && designFor !== designKey) {
      setDesignFor(designKey);
      pickDesign(instructions.trim(), "instructions");
    }
    setStep(n);
  };

  const generate = async () => {
    setGenerating(true);
    setGenError("");
    try {
      const { slides, videoNote } = await ai.run("deck", {
        topic,
        minutes,
        // Asking for videos in the instructions counts as choosing them.
        contents: wantsVideo ? (contents.includes("video") ? contents : [...contents, "video"]) : contents.filter((c) => c !== "video"),
        ...(videoCount !== null && plannedVideos > 0 ? { videos: plannedVideos } : {}),
        subtopics: subtopics.map(({ title, minutes }) => ({ title, minutes })),
        summary: useSurvey ? teamSummary : null,
        instructions: instructions.trim(),
        rules,
      });
      if (!slides.length) throw new Error("The AI returned an empty deck. Try again.");
      const plan = slides.map(toDeckSlide);
      const theme = design?.theme ?? team.theme;
      const custom = design?.custom ?? undefined;
      const look = resolveTheme(theme, custom);
      const transition = look.transition;
      const id = `t${Date.now()}`;
      await putDeck(id, await buildDeck(plan, look, transition, topic));
      update((s) => ({
        ...s,
        trainings: [
          {
            id,
            topic,
            minutes,
            status: "draft",
            sharedWithTeam: false,
            theme,
            ...(custom ? { design: custom } : {}),
            transition,
            source: "generated",
            ...(videoNote ? { notice: videoNote } : {}),
            slides: plan.map((x) => ({ kind: x.kind, title: x.title, bullets: [], notes: x.notes, minutes: x.minutes })),
          },
          ...s.trainings,
        ],
      }));
      dropDraft();
      router.push(`/manager/training/edit/?id=${id}`);
    } catch (e) {
      setGenError(aiErrorMessage(e));
      setGenerating(false);
    }
  };

  // Start from slides the manager already has: the file becomes the
  // training as it is (no AI), and opens in the editor.
  const startFromFile = async (f: File) => {
    setUploadError("");
    setUploading(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const d = await PptxDoc.load(bytes); // checks it's a real presentation
      if (!d.count) throw new Error("That presentation has no slides.");
      const per = Math.max(1, Math.round(minutes / d.count));
      const id = `t${Date.now()}`;
      await putDeck(id, bytes);
      const name = f.name.replace(/\.pptx$/i, "").trim();
      update((s) => ({
        ...s,
        trainings: [
          {
            id,
            topic: d.title(0) || name || "Uploaded slides",
            minutes: per * d.count,
            status: "draft",
            sharedWithTeam: false,
            transition: d.transition(),
            source: "uploaded",
            slides: summarize(d, Array.from({ length: d.count }, () => ({ kind: "idea", title: "", bullets: [], notes: "", minutes: per }))),
          },
          ...s.trainings,
        ],
      }));
      dropDraft();
      router.push(`/manager/training/edit/?id=${id}`);
    } catch (e) {
      setUploadError(e instanceof Error && /zip|central directory|end of data/i.test(e.message) ? "That file isn't a .pptx PowerPoint file." : aiErrorMessage(e));
      setUploading(false);
    }
  };

  // The subtopic list with its undo, redo, reorder and timing controls: on
  // the Subtopics step and in the Review's Subtopics field.
  const outlineEditor = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2">
          <button type="button" className={btn.secondary} onClick={undo} disabled={!hist.past.length}>
            <Icon name="undo" size={18} />
            Undo
          </button>
          <button type="button" className={btn.secondary} onClick={redo} disabled={!hist.future.length}>
            <Icon name="redo" size={18} />
            Redo
          </button>
        </span>
        <span className="text-muted">{subtopics.length} subtopics</span>
        <span className={totalMin > minutes ? "font-medium text-warn" : "text-muted"}>
          {totalMin} of {minutes} min planned
        </span>
      </div>
      {subsLoading && (
        <AiWait label={`Planning subtopics for ${minutes} minutes…`} seconds={10} />
      )}
      {subsError && (
        <p role="alert" className="text-sm text-warn">
          {subsError} Showing a basic outline instead.
        </p>
      )}
      <ol className="flex flex-col rounded-md border border-line">
        {subtopics.map((s, i) => (
          <li
            key={s.id}
            ref={(el) => { register(s.id)(el); sortable.itemRef(i)(el); }}
            className="relative flex flex-wrap items-center gap-2 border-b border-line bg-surface px-2 py-1.5 last:border-b-0"
          >
            <DragHandle {...sortable.handleProps(i, s.title)} active={sortable.isActive(i)} />
            <span className="w-6 text-center text-xs font-medium text-muted">{i + 1}</span>
            <input
              aria-label={`Subtopic ${i + 1}`}
              value={s.title}
              onChange={(e) => {
                const v = e.target.value;
                changeSubs((cur) => cur.map((x) => (x.id === s.id ? { ...x, title: v } : x)), `title:${s.id}`);
              }}
              className="min-h-10 min-w-0 flex-[1_1_220px] rounded-md border border-transparent px-2 text-sm hover:border-line focus:border-brand focus:outline-none"
            />
            <span className="flex items-center gap-1.5 text-sm text-muted">
              <MinutesInput
                aria-label={`Minutes for subtopic ${i + 1}`}
                value={s.minutes}
                max={30}
                onChange={(n) => changeSubs((cur) => cur.map((x) => (x.id === s.id ? { ...x, minutes: n } : x)), `minutes:${s.id}`)}
                className="min-h-10 w-12 rounded-md border border-line-strong px-2 text-center text-ink"
              />
              min
            </span>
            <span className="flex">
              <button
                type="button"
                aria-label={`Remove ${s.title}`}
                onClick={() => changeSubs((cur) => cur.filter((x) => x.id !== s.id))}
                className={btn.icon}
              >
                <Icon name="trash" size={16} />
              </button>
            </span>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => changeSubs((cur) => [...cur, ...withIds([{ title: "New subtopic", minutes: 2 }])])}
        className={btn.ghost + " self-start"}
      >
        <Icon name="plus" size={16} />
        Add subtopic
      </button>
      <SortableAnnouncer text={sortable.announce} />
    </>
  );

  return (
    <>
      <CreationProgress at={step === 5 ? 1 : 0} />
      <PageHeader
        title={restored || draftId ? "Draft training" : "New training"}
        meta={savedAt ? `Draft saved ${formatSaved(savedAt)}` : "Discussion slides for your team"}
        back={{ href: "/manager/trainings/", label: "Trainings" }}
      />
      <div className="mx-auto mt-3 max-w-6xl px-4 sm:px-6">
        {bannerHidden ? (
          <button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-brand underline underline-offset-[3px]" onClick={() => setTouring(true)}>
            How the AI helps
          </button>
        ) : (
          <div className="flex items-center gap-3 rounded-xl bg-[#fef7e0] px-4 py-2 text-sm text-[#5c3c00]">
            <span className="flex-1">First time making a training? See how the AI helps in under a minute.</span>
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
      <PageBody>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="Steps" data-tour="steps" className="lg:sticky lg:top-20">
            <ol className="flex gap-1 overflow-x-auto rounded-md border border-line bg-surface p-1 lg:flex-col lg:gap-0 lg:p-0">
              {steps.map((s, i) => {
                const state = i === step ? "current" : i < step ? "done" : "todo";
                return (
                  <li key={s.label} className="flex-none lg:border-b lg:border-line lg:last:border-b-0">
                    <button
                      type="button"
                      disabled={i > step}
                      onClick={() => goTo(i)}
                      aria-current={state === "current" ? "step" : undefined}
                      className={
                        "flex w-full items-center gap-3 rounded-sm px-3 py-2.5 text-left lg:rounded-none lg:border-l-[3px] lg:px-4 lg:py-3 " +
                        (state === "current"
                          ? "bg-brand-wash lg:border-brand"
                          : "lg:border-transparent " + (state === "done" ? "hover:bg-subtle" : ""))
                      }
                    >
                      <span
                        className={
                          "flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold " +
                          (state === "done"
                            ? "bg-brand text-white"
                            : state === "current"
                              ? "border-2 border-brand text-brand-ink"
                              : "border border-line-strong text-muted")
                        }
                      >
                        {state === "done" ? <Icon name="check" size={14} /> : i + 1}
                      </span>
                      <span className="flex flex-col">
                        <span className={"whitespace-nowrap text-sm font-medium " + (state === "todo" ? "text-muted" : "text-ink")}>{s.label}</span>
                        <span className="hidden text-xs text-muted lg:block">{s.hint}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <Panel
            title={["Choose a topic or upload your own slides", "Set the length", "Choose slide contents", "Plan the subtopics", "Instructions for the AI", "Review and generate"][step]}
            subtitle={
              [
                "Ranked by what this week's team summary shows the team needs most",
                "Most team discussions run 5 to 10 minutes",
                "Every slide includes speaker notes with talking points and timing",
                `Fit to ${minutes} minutes · reorder, rename or retime each one`,
                "Optional. These win over your team's AI rules for this training",
                "Check the details, then generate the slide deck",
              ][step]
            }
            bodyClassName=""
          >
            <div className="p-5">
              {step === 0 && topicsState === "loading" && (
                <AiWait className="mb-3" label="Reading this week's summary and suggesting topics…" seconds={5} />
              )}
              {step === 0 && topicsState === "failed" && (
                <p role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-warn">
                  {topicsError} Showing sample topics instead.
                  <button type="button" className={btn.ghost} onClick={() => loadTopics(topicAsk)}>
                    Try again
                  </button>
                </p>
              )}
              {step === 0 && (
                <div data-tour="need" className="mb-4 flex flex-col gap-1 rounded-md bg-brand-wash px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-medium text-brand-ink">
                    <Icon name="sparkle" size={16} />
                    {weekSummary ? "What the team needs this week" : "What the team needed last week"}
                  </p>
                  <p className="text-base">{teamSummary.topNeed[0].toUpperCase() + teamSummary.topNeed.slice(1)}</p>
                  {teamSummary.friction.length > 0 && (
                    <details className="group">
                      <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-brand">
                        <Icon name="chevronRight" size={16} className="transition-transform group-open:rotate-90" />
                        Friction and issues from the summary
                      </summary>
                      <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
                        {[...teamSummary.friction, ...teamSummary.issues].map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              )}
              {step === 0 && (
                <fieldset data-tour="topics" className="flex flex-col divide-y divide-line rounded-md border border-line">
                  <legend className="sr-only">Topics</legend>
                  {topics.map((t, i) => (
                    <div key={i} className={"flex items-start gap-3 px-4 py-3.5 " + (picked === i ? "bg-brand-wash" : "")}>
                      <input
                        id={`topic-${i}`}
                        type="radio"
                        name="topic"
                        checked={picked === i}
                        onChange={() => setPicked(i)}
                        className="mt-1 h-4 w-4 accent-brand"
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        {editing === i ? (
                          <input
                            autoFocus
                            aria-label="Topic"
                            value={t.title}
                            onChange={(e) => setTopics(topics.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
                            onBlur={() => setEditing(null)}
                            onKeyDown={(e) => e.key === "Enter" && setEditing(null)}
                            className={inputCls + " font-medium"}
                          />
                        ) : (
                          <label htmlFor={`topic-${i}`} className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {t.title}
                            {i === 0 && <span className="text-xs font-medium text-brand-ink">Recommended</span>}
                          </label>
                        )}
                        <span className="text-sm text-muted">{t.why[0].toUpperCase() + t.why.slice(1)}</span>
                      </div>
                      <button type="button" aria-label={`Edit ${t.title}`} className={btn.icon} onClick={() => { setPicked(i); setEditing(i); }}>
                        <Icon name="edit" size={16} />
                      </button>
                    </div>
                  ))}
                  <div className={"flex items-start gap-3 px-4 py-3.5 " + (picked === -1 ? "bg-brand-wash" : "")}>
                    <input
                      id="topic-custom"
                      type="radio"
                      name="topic"
                      checked={picked === -1}
                      onChange={() => setPicked(-1)}
                      className="mt-3 h-4 w-4 accent-brand"
                    />
                    <div className="flex flex-1 flex-col gap-1.5">
                      <label htmlFor="topic-custom-text" className="text-sm font-medium">
                        Your own topic
                      </label>
                      <input
                        id="topic-custom-text"
                        type="text"
                        value={custom}
                        onFocus={() => setPicked(-1)}
                        onChange={(e) => { setCustom(e.target.value); setPicked(-1); }}
                        placeholder="e.g. Running meetings that end on time"
                        className={inputCls}
                      />
                    </div>
                  </div>
                </fieldset>
              )}

              {step === 0 && (
                <form
                  className="mt-4 flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (topicAsk.trim()) loadTopics(topicAsk.trim());
                  }}
                >
                  <label className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1.5 text-sm font-medium" htmlFor="topic-ask">
                    Suggest topics about…
                    <input
                      id="topic-ask"
                      value={topicAsk}
                      onChange={(e) => setTopicAsk(e.target.value)}
                      placeholder="e.g. running meetings, or something for new hires"
                      className={inputCls + " font-normal"}
                    />
                  </label>
                  <button type="submit" className={btn.secondary} disabled={!topicAsk.trim() || topicsState === "loading"}>
                    <Icon name="sparkle" size={16} />
                    Suggest
                  </button>
                </form>
              )}

              {step === 0 && (
                <div className="mt-6 flex flex-col gap-3">
                  <div className="flex items-center gap-3 text-sm text-muted" aria-hidden="true">
                    <span className="h-px flex-1 bg-line" />
                    or
                    <span className="h-px flex-1 bg-line" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3.5">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium" id="upload-label">
                        Already have slides?
                      </span>
                      <span className="text-sm text-muted" id="upload-hint">
                        Upload a .pptx and it opens in the editor as it is. You can still revise it with AI there.
                      </span>
                    </span>
                    <label className={btn.secondary + " cursor-pointer has-[:focus-visible]:outline-3 " + (uploading ? "pointer-events-none opacity-60" : "")}>
                      {uploading ? <Spinner size={16} /> : <Icon name="upload" size={16} />}
                      {uploading ? "Opening…" : "Upload .pptx"}
                      <input
                        type="file"
                        accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                        className="sr-only"
                        disabled={uploading}
                        aria-describedby="upload-hint"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) startFromFile(f);
                        }}
                      />
                    </label>
                  </div>
                  {uploadError && (
                    <p role="alert" className="text-sm text-danger">
                      {uploadError}
                    </p>
                  )}
                </div>
              )}

              {step === 1 && (
                <div className="flex max-w-md flex-col gap-4">
                  <div className="flex flex-col gap-3 text-sm">
                    <span className="flex items-center justify-between gap-3">
                      <label htmlFor="length-minutes" className="font-medium">
                        Discussion length
                      </label>
                      {/* Any whole number of minutes; the slider covers the usual range. */}
                      <span className="flex items-center gap-1.5 text-h2 font-semibold">
                        <MinutesInput
                          id="length-minutes"
                          value={minutes}
                          max={60}
                          onChange={(n) => { setMinutes(n); resetSubs(null); }}
                          className="min-h-11 w-16 rounded-md border border-line-strong px-2 text-center"
                        />
                        min
                      </span>
                    </span>
                    <input
                      type="range"
                      aria-label="Discussion length in minutes"
                      min={5}
                      max={30}
                      step={1}
                      value={Math.min(30, Math.max(5, minutes))}
                      onChange={(e) => { setMinutes(Number(e.target.value)); resetSubs(null); }}
                      className="w-full accent-brand"
                    />
                    <span className="flex justify-between text-xs text-muted">
                      <span>5 min</span>
                      <span>30 min</span>
                    </span>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="grid gap-x-6 sm:grid-cols-2">
                  {contentOptions.map((c) => (
                    <label key={c.id} className="flex min-h-11 items-center gap-3 border-b border-line text-sm">
                      <input
                        type="checkbox"
                        checked={contents.includes(c.id)}
                        onChange={(e) =>
                          setContents(e.target.checked ? [...contents, c.id] : contents.filter((x) => x !== c.id))
                        }
                        className="h-4 w-4 accent-brand"
                      />
                      {c.label}
                      {c.id === "video" && (
                        <span className="ml-auto whitespace-nowrap rounded-full bg-brand-wash px-2.5 py-0.5 text-xs font-medium text-brand-ink">
                          Up to {maxVideos} in {minutes} min
                        </span>
                      )}
                    </label>
                  ))}
                </div>
              )}

              {step === 3 && (
                <div className="flex flex-col gap-3">
                  {outlineEditor}
                  <form
                    className="flex flex-wrap items-end gap-2 border-t border-line pt-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (outlineAsk.trim()) {
                        planSubtopics(outlineAsk.trim());
                        setOutlineAsk("");
                      }
                    }}
                  >
                    <label className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1.5 text-sm font-medium" htmlFor="outline-ask">
                      Change the outline…
                      <input
                        id="outline-ask"
                        value={outlineAsk}
                        onChange={(e) => setOutlineAsk(e.target.value)}
                        placeholder="e.g. Add a role-play and cut the intro to 1 minute"
                        className={inputCls + " font-normal"}
                      />
                    </label>
                    <button type="submit" className={btn.secondary} disabled={!outlineAsk.trim() || subsLoading}>
                      <Icon name="sparkle" size={16} />
                      Re-plan
                    </button>
                  </form>
                </div>
              )}

              {step === 4 && (
                <div className="flex flex-col gap-5">
                  <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="ai-instructions">
                    Anything the AI should know?
                    <textarea
                      id="ai-instructions"
                      rows={4}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="e.g. No more than 5 bullets per slide, and vary the design."
                      className={inputCls + " py-2 font-normal"}
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
                      <input
                        type="checkbox"
                        role="switch"
                        aria-describedby="allow-custom-hint"
                        className="h-5 w-5 accent-[#0842a0]"
                        checked={allowCustom}
                        onChange={(e) => setAllowCustom(e.target.checked)}
                      />
                      Let the AI create a new theme
                    </label>
                    <p id="allow-custom-hint" className="pl-8 text-sm text-muted">
                      {allowCustom
                        ? "If none of the 6 themes fits what you asked for, the AI can pick new colors and fonts."
                        : "The AI will only pick one of the 6 existing themes."}{" "}
                      It picks the design when you continue, and you can check it before generating.
                    </p>
                  </div>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
                    <input type="checkbox" className="h-5 w-5 accent-[#0842a0]" checked={useSurvey} onChange={(e) => setUseSurvey(e.target.checked)} />
                    Consider survey results in presentation design
                  </label>
                  <div className="rounded-xl bg-surface p-4">
                    <h3 className="mb-2 flex flex-wrap items-center justify-between gap-2 text-base font-medium">
                      Your team&apos;s AI rules
                      <button type="button" className={btn.ghost} onClick={() => setRulesOpen(true)}>
                        <Icon name="edit" size={16} />
                        Edit rules
                      </button>
                    </h3>
                    {rules.length ? (
                      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted">
                        {rules.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted">No rules are turned on.</p>
                    )}
                  </div>
                </div>
              )}

              {step === 5 && (
                <dl className="divide-y divide-line rounded-md border border-line text-sm">
                  <ReviewRow
                    label="Topic"
                    editor={<input aria-label="Topic" value={topic} onChange={(e) => setTopicText(e.target.value)} className={inputCls + " font-normal"} />}
                    ai={{ placeholder: "e.g. Make it about remote meetings", busy: topicBusy, onAsk: reviseTopic }}
                  >
                    {topicBusy ? <AiWait label="Rewording the topic…" seconds={5} /> : topic}
                    {topicError && <span role="alert" className="font-normal text-warn">{topicError}</span>}
                  </ReviewRow>
                  <ReviewRow
                    label="Length"
                    editor={
                      <span className="flex items-center gap-1.5 font-normal">
                        <MinutesInput aria-label="Length in minutes" value={minutes} max={60} onChange={setMinutes} className="min-h-10 w-14 rounded-md border border-line-strong px-2 text-center" />
                        min
                      </span>
                    }
                  >
                    {minutes} min
                  </ReviewRow>
                  <ReviewRow
                    label="Slide contents"
                    editor={
                      <div className="grid gap-x-6 font-normal sm:grid-cols-2">
                        {contentOptions.map((c) => (
                          <label key={c.id} className="flex min-h-10 items-center gap-3">
                            <input
                              type="checkbox"
                              checked={contents.includes(c.id)}
                              onChange={(e) => setContents(e.target.checked ? [...contents, c.id] : contents.filter((x) => x !== c.id))}
                              className="h-4 w-4 accent-brand"
                            />
                            {c.label}
                          </label>
                        ))}
                      </div>
                    }
                  >
                    {contentOptions.filter((c) => contents.includes(c.id)).map((c) => c.label).join(", ") || "None"}
                  </ReviewRow>
                  <ReviewRow
                    label="Subtopics"
                    editor={<div className="flex flex-col gap-3 font-normal">{outlineEditor}</div>}
                    ai={{ placeholder: "e.g. Add a role-play and cut the intro to 1 minute", busy: subsLoading, onAsk: (ask) => planSubtopics(ask) }}
                  >
                    {subsLoading ? (
                      <AiWait label={`Planning subtopics for ${minutes} minutes…`} seconds={10} />
                    ) : (
                      <>
                        <ol className="flex list-decimal flex-col gap-0.5 pl-5">
                          {subtopics.map((x) => (
                            <li key={x.id}>
                              {x.title} <span className="font-normal text-muted">({x.minutes} min)</span>
                            </li>
                          ))}
                        </ol>
                        {totalMin !== minutes && (
                          <span role="status" className="font-normal text-warn">
                            {totalMin} of {minutes} min planned.
                          </span>
                        )}
                      </>
                    )}
                  </ReviewRow>
                  <ReviewRow
                    label="Design"
                    editor={
                      <DesignEditor
                        design={design}
                        aiDesign={aiDesign}
                        teamTheme={team.theme}
                        onChange={setDesignByHand}
                      />
                    }
                    ai={{
                      placeholder: "e.g. Bright orange with star graphics, but keep it professional",
                      busy: designState === "loading" || generating,
                      onAsk: (ask) => pickDesign(ask, "ask"),
                      extra: (
                        <label className="flex items-center gap-2 font-normal">
                          <input type="checkbox" role="switch" className="h-4 w-4 accent-brand" checked={allowCustom} onChange={(e) => setAllowCustom(e.target.checked)} />
                          Let the AI create a new theme
                        </label>
                      ),
                    }}
                  >
                    <DesignSummary
                      design={design}
                      teamTheme={team.theme}
                      state={designState}
                      error={designError}
                      onRetry={() => pickDesign(instructions.trim(), "instructions")}
                      onUseDefault={() => setDesignByHand(null)}
                    />
                  </ReviewRow>
                  <ReviewRow
                    label="Videos"
                    editor={
                      <span className="flex flex-wrap items-center gap-1.5 font-normal">
                        <MinutesInput
                          aria-label="Number of videos"
                          value={plannedVideos}
                          min={0}
                          max={maxVideos}
                          onChange={(n) => setVideoCount(Math.min(n, maxVideos))}
                          className="min-h-10 w-14 rounded-md border border-line-strong px-2 text-center"
                        />
                        video{plannedVideos === 1 ? "" : "s"} <span className="text-muted">(up to {maxVideos} in {minutes} min)</span>
                      </span>
                    }
                  >
                    {!wantsVideo ? (
                      "None"
                    ) : (
                      <span className="flex flex-col gap-1">
                        <span>
                          {plannedVideos} video{plannedVideos === 1 ? "" : "s"}
                          <span className="ml-2 whitespace-nowrap rounded-full bg-brand-wash px-2.5 py-0.5 text-xs font-medium text-brand-ink">
                            Up to {maxVideos} in {minutes} min
                          </span>
                        </span>
                        {videoCount === null && asked !== null && asked > maxVideos && (
                          <span role="status" className="font-normal text-warn">
                            You asked for {asked}; {maxVideos} fit in {minutes} minutes. Make the training longer to fit more.
                          </span>
                        )}
                      </span>
                    )}
                  </ReviewRow>
                  <ReviewRow
                    label="Instructions"
                    editor={
                      <textarea
                        aria-label="Instructions for the AI"
                        rows={4}
                        value={instructions}
                        onChange={(e) => setInstructions(e.target.value)}
                        className={inputCls + " py-2 font-normal"}
                      />
                    }
                  >
                    {instructions.trim() || "None"}
                  </ReviewRow>
                  <ReviewRow
                    label="Survey results"
                    editor={
                      <label className="flex min-h-10 items-center gap-2 font-normal">
                        <input type="checkbox" className="h-4 w-4 accent-brand" checked={useSurvey} onChange={(e) => setUseSurvey(e.target.checked)} />
                        Consider survey results in presentation design
                      </label>
                    }
                  >
                    {useSurvey ? "Considered" : "Not used"}
                  </ReviewRow>
                </dl>
              )}
              {step === 5 && !generating && (
                <p className="mt-3 text-sm text-muted">
                  AI writes the deck and speaker notes. If you chose videos, it searches YouTube and checks each link
                  exists before it goes on a slide.
                </p>
              )}
              {step === 5 && generating && <AiWait className="mt-3" label="Writing your slides and speaker notes…" seconds={45} />}
              {step === 5 && genError && (
                <p role="alert" className="mt-3 rounded-md border border-[#f3c1bd] bg-[#fdf0ef] p-3 text-sm text-[#b42318]">
                  {genError}
                </p>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-subtle px-5 py-3">
              {step === 0 ? (
                <Link href="/manager/trainings/" className={btn.secondary}>
                  Cancel
                </Link>
              ) : (
                <button type="button" className={btn.secondary} onClick={() => setStep(step - 1)}>
                  Back
                </button>
              )}
              <span className="ml-auto flex flex-wrap items-center gap-2">
              <button type="button" data-tour="save-draft" className={btn.ghost} disabled={generating || (!unsaved && !!savedSnap)} onClick={saveDraft}>
                {!unsaved && savedSnap ? (
                  <>
                    <Icon name="check" size={16} />
                    Draft saved
                  </>
                ) : (
                  "Save as draft"
                )}
              </button>
              {step < 5 ? (
                <button
                  type="button"
                  className={btn.primary}
                  disabled={!topic || (step === 0 && topicsState === "loading" && picked !== -1) || (step === 3 && subsLoading)}
                  onClick={() => goTo(step + 1)}
                >
                  Continue
                </button>
              ) : (
                <button type="button" className={btn.primary} disabled={generating || designState === "loading" || !topic || !subtopics.length} onClick={generate}>
                  <Icon name="sparkle" size={16} />
                  {generating ? "Generating slides…" : "Generate slides"}
                </button>
              )}
              </span>
            </footer>
          </Panel>
        </div>
      </PageBody>
      <AiRulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <Tour stops={tourStops} open={touring} onClose={endTour} />
      <Modal open={!!leave.target} onClose={leave.stay} title="Save this training as a draft?">
        <p className="text-base text-muted">
          You haven&apos;t generated slides yet. Save it as a draft and you can pick up on this step from the Trainings tab.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={btn.ghost}
            onClick={() => {
              dropDraft();
              leave.go();
            }}
          >
            {draftId ? "Delete draft" : "Discard"}
          </button>
          <button type="button" className={btn.secondary} onClick={leave.stay}>
            Stay on page
          </button>
          <button
            type="button"
            className={btn.primary}
            autoFocus
            onClick={() => {
              saveDraft();
              leave.go();
            }}
          >
            Save as draft
          </button>
        </div>
      </Modal>
    </>
  );
}

function formatSaved(iso: string) {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return today ? `at ${time}` : `${formatDate(iso.slice(0, 10))} at ${time}`;
}

// The Design row on Review: what the AI picked (or the team default), with
// color swatches, fonts and the AI's reason.
function DesignSummary({
  design,
  teamTheme,
  state,
  error,
  onRetry,
  onUseDefault,
}: {
  design: Design | null;
  teamTheme: ThemeId;
  state: "idle" | "loading" | "failed";
  error: string;
  onRetry: () => void;
  onUseDefault: () => void;
}) {
  if (state === "loading") return <AiWait label="Choosing a design from your instructions…" seconds={8} />;
  const look = resolveTheme(design?.theme ?? teamTheme, design?.custom);
  const name = !design
    ? `${themes[teamTheme].name} (team default)`
    : design.custom
      ? `Custom: ${design.custom.name} (based on ${themes[design.theme].name})`
      : `${themes[design.theme].name}${design.theme === teamTheme ? " (team default)" : ""}`;
  return (
    <div className="flex flex-col gap-2">
      {state === "failed" && (
        <p role="alert" className="flex flex-wrap items-center gap-2 font-normal text-warn">
          {error} Using the team default for now.
          <button type="button" className={btn.ghost} onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      <span>{name}</span>
      {design?.reason && <span className="font-normal text-muted">{design.reason}</span>}
      <Palette look={look} />
      {design?.custom?.motif && (
        <span className="flex items-center gap-1.5 font-normal text-muted">
          Graphics: {motifs[design.custom.motif].name.toLowerCase()} in a corner of every slide, in
          <span className="h-4 w-4 rounded border border-line-strong" style={{ background: `#${design.custom.motifColor ?? look.accent}` }} aria-hidden="true" />
          {design.custom.motifColor ? `#${design.custom.motifColor}` : "the accent color"}
        </span>
      )}
      {design?.autoFixed && <span className="font-normal text-muted">Some text colors were adjusted so they&apos;re easy to read.</span>}
      <span className="font-normal text-muted">You can change the theme later in the editor.</span>
      {design && (
        <button type="button" className={btn.secondary + " self-start"} onClick={onUseDefault}>
          Use team default ({themes[teamTheme].name})
        </button>
      )}
    </div>
  );
}

// One field on Review. "Edit" swaps the value for its controls in place;
// "Ask AI to Change" (only where the AI helps) opens a prompt box.
function ReviewRow({
  label,
  children,
  editor,
  ai,
}: {
  label: string;
  children: ReactNode;
  editor?: ReactNode;
  ai?: { placeholder: string; busy: boolean; onAsk: (text: string) => void; extra?: ReactNode };
}) {
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const id = useId();
  return (
    // Label | value | buttons on wide screens; on phones the buttons sit next
    // to the label, above the value.
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[160px_minmax(0,1fr)_auto]">
      <dt className="col-start-1 row-start-1 self-center text-muted sm:self-start sm:pt-1.5">{label}</dt>
      <dd className="col-span-2 flex min-w-0 flex-col gap-2 font-medium sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:pt-1.5">
        {editing && editor ? editor : children}
      </dd>
      {(editor || ai) && (
        <span className="col-start-2 row-start-1 flex flex-wrap justify-end gap-0.5 sm:col-start-3 sm:flex-col sm:items-end">
          {editor && (
            <button type="button" className={sideBtn} aria-expanded={editing} aria-label={editing ? `Done editing ${label}` : `Edit ${label}`} onClick={() => setEditing(!editing)}>
              <Icon name={editing ? "check" : "edit"} size={16} />
              {editing ? "Done" : "Edit"}
            </button>
          )}
          {ai && (
            <button type="button" className={sideBtn} aria-expanded={asking} aria-label={`Ask AI to change ${label}`} disabled={ai.busy} onClick={() => setAsking(!asking)}>
              <Icon name="sparkle" size={16} />
              Ask AI to Change
            </button>
          )}
        </span>
      )}
      {ai && asking && (
        <form
          className="col-span-2 flex flex-col gap-2 rounded-md border border-line bg-subtle p-3 sm:col-span-2 sm:col-start-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim() || ai.busy) return;
            ai.onAsk(text.trim());
            setText("");
            setAsking(false);
            setEditing(false);
          }}
        >
          <label htmlFor={id} className="text-sm font-medium">
            What should the AI change about the {label.toLowerCase()}?
          </label>
          <span className="flex flex-wrap items-center gap-2">
            <input
              id={id}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setAsking(false)}
              placeholder={ai.placeholder}
              className={inputCls + " min-w-0 flex-[1_1_16rem] font-normal"}
            />
            <button type="submit" className={btn.secondary} disabled={!text.trim() || ai.busy}>
              <Icon name="sparkle" size={16} />
              Change
            </button>
            <button type="button" className={btn.ghost} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </span>
          {ai.extra}
        </form>
      )}
    </div>
  );
}

// Small text buttons for the side of a Review field.
const sideBtn =
  "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-sm font-medium text-brand hover:bg-brand-wash hover:text-brand-ink disabled:opacity-40 disabled:hover:bg-transparent";

// Changing the design by hand on Review: the theme and its graphics. A
// custom design the AI made stays on the list so it can be picked again.
function DesignEditor({
  design,
  aiDesign,
  teamTheme,
  onChange,
}: {
  design: Design | null;
  aiDesign: Design | null;
  teamTheme: ThemeId;
  onChange: (d: Design | null) => void;
}) {
  const theme = design?.theme ?? teamTheme;
  const motif = design?.custom?.motif ?? "";
  const fromAi = !!design?.custom && !!aiDesign?.custom && design.custom.colors === aiDesign.custom.colors;
  const handColors = !fromAi && !!design?.custom && Object.keys(design.custom.colors).length > 0; // colors changed here
  const value = fromAi ? "custom" : handColors ? "mine" : theme;
  const motifColor = design?.custom?.motifColor ?? "";
  const look = resolveTheme(theme, design?.custom);
  // One color changed by hand. Every other color is kept as shown, so
  // changing the accent doesn't shift the rest.
  const editColor = (key: PaletteKey, hex: string) => {
    const base = design?.custom;
    const colors = { ...Object.fromEntries(paletteKeys.map((k) => [k, look[k]])), [key]: hex } as CustomDesign["colors"];
    const name = base?.name ?? "Your colors";
    onChange({ theme, custom: { ...base, name, colors }, reason: design?.reason ?? "", autoFixed: false });
  };
  // The design with these graphics (and their own color, "" for the accent).
  const withMotif = (t: ThemeId, base: Design["custom"], m: MotifId | "", color = motifColor): Design | null => {
    const custom: CustomDesign | null = base ? { ...base, motif: m || undefined } : m ? { name: `${themes[t].name} ${motifs[m].name}`, colors: {}, motif: m } : null;
    if (custom) {
      if (m && color) custom.motifColor = color;
      else delete custom.motifColor;
      if (!custom.motif) delete custom.motif;
    }
    if (!custom && t === teamTheme) return null;
    return { theme: t, custom, reason: "", autoFixed: false };
  };
  return (
    <span className="flex flex-col gap-3 font-normal">
      <Palette look={look} onEdit={editColor} />
      {contrastProblems(look).length > 0 && (
        <span role="status" className="text-sm text-warn">
          Some text may be hard to read with these colors.
        </span>
      )}
      <span className="flex flex-wrap gap-4">
        <label className="flex flex-col gap-1.5 text-sm">
          Theme
          <select
            value={value}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "mine") return;
              if (v === "custom" && aiDesign) onChange(withMotif(aiDesign.theme, aiDesign.custom, motif));
              else onChange(withMotif(v as ThemeId, null, motif));
            }}
            className={inputCls + " w-auto"}
          >
            {handColors && <option value="mine">Custom: {design?.custom?.name}</option>}
            {aiDesign?.custom && <option value="custom">Custom: {aiDesign.custom.name}</option>}
            {themeList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.id === teamTheme ? " (team default)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          Graphics
          <select
            value={motif}
            onChange={(e) => onChange(withMotif(theme, design?.custom ?? null, e.target.value as MotifId | ""))}
            className={inputCls + " w-auto"}
          >
            <option value="">None</option>
            {motifIds.map((m) => (
              <option key={m} value={m}>
                {motifs[m].name}
              </option>
            ))}
          </select>
        </label>
        {motif && (
          <span className="flex flex-col gap-1.5 text-sm">
            <label htmlFor="motif-color">Graphics color</label>
            <span className="flex items-center gap-2">
              <input
                id="motif-color"
                type="color"
                value={`#${motifColor || look.accent}`}
                onChange={(e) => onChange(withMotif(theme, design?.custom ?? null, motif, e.target.value.slice(1).toUpperCase()))}
                className="h-11 w-14 cursor-pointer rounded-md border border-line-strong bg-field p-1"
              />
              {motifColor && (
                <button type="button" className={btn.ghost} onClick={() => onChange(withMotif(theme, design?.custom ?? null, motif, ""))}>
                  Use accent
                </button>
              )}
            </span>
          </span>
        )}
      </span>
    </span>
  );
}

// A design's colors and fonts, as shown on Review. With onEdit (while
// editing the design) each swatch is a color picker.
function Palette({ look, onEdit }: { look: ReturnType<typeof resolveTheme>; onEdit?: (key: PaletteKey, hex: string) => void }) {
  const swatches: [string, PaletteKey][] = [
    ["Background", "bg"],
    ["Titles", "title"],
    ["Text", "ink"],
    ["Accent", "accent"],
    ["Labels", "label"],
    ["Cards", "card"],
  ];
  return (
    <>
      <ul className="flex flex-wrap gap-2" aria-label="Colors">
        {swatches.map(([label, key]) => (
          <li key={key} className="flex items-center gap-1.5 text-xs font-normal text-muted">
            {onEdit ? (
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="color"
                  aria-label={`${label} color`}
                  value={`#${look[key]}`}
                  onChange={(e) => onEdit(key, e.target.value.slice(1).toUpperCase())}
                  className="h-7 w-7 cursor-pointer rounded border border-line-strong bg-field p-0.5"
                />
                {label}
              </label>
            ) : (
              <>
                <span className="h-5 w-5 rounded border border-line-strong" style={{ background: `#${look[key]}` }} aria-hidden="true" />
                {label}
              </>
            )}
          </li>
        ))}
      </ul>
      <span className="font-normal text-muted">
        Fonts: {look.headFont === look.bodyFont ? look.headFont : `${look.headFont} (titles), ${look.bodyFont} (text)`}
      </span>
    </>
  );
}
