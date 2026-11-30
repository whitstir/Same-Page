"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { contentOptions, suggestSubtopics, teamSummary, topicSuggestions, type ContentId } from "@/lib/data";
import { activeRules, aiErrorMessage, toDeckSlide, useAI } from "@/lib/ai";
import { buildDeck } from "@/lib/deck";
import { putDeck } from "@/lib/deckStore";
import { themes } from "@/lib/themes";
import { btn, inputCls, MinutesInput, PageBody, PageHeader, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useFlip } from "@/lib/useFlip";
import { AiWait } from "@/components/AiWait";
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

export default function NewTraining() {
  const router = useRouter();
  const { update, goals, team } = useStore();
  const rules = activeRules(team.rules);
  const [topicAsk, setTopicAsk] = useState(""); // "Suggest topics about…"
  const [outlineAsk, setOutlineAsk] = useState(""); // "Change the outline…"
  const [instructions, setInstructions] = useState("");
  const [useSurvey, setUseSurvey] = useState(true);
  const ai = useAI();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(0); // index into topics, or -1 for custom
  const [topics, setTopics] = useState<{ title: string; why: string }[]>([]);
  const [topicsState, setTopicsState] = useState<"loading" | "ready" | "failed">("loading");
  const [topicsError, setTopicsError] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [custom, setCustom] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [contents, setContents] = useState<ContentId[]>(["intro", "idea", "discussion", "scenario", "video", "wrap-up"]);
  // Subtopics keep their own undo history. Typing in one field counts as one step.
  const [hist, setHist] = useState<{ past: Sub[][]; present: Sub[] | null; future: Sub[][]; last: string | null }>({
    past: [],
    present: null,
    future: [],
    last: null,
  });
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
  const [subsFor, setSubsFor] = useState(""); // topic + length the subtopics were planned for
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsError, setSubsError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState("");

  const topic = picked === -1 ? custom.trim() : topics[picked]?.title ?? "";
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
    loadTopics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const goTo = (n: number) => {
    if (n === 3) planSubtopics();
    setStep(n);
  };

  const generate = async () => {
    setGenerating(true);
    setGenError("");
    try {
      const { slides } = await ai.run("deck", {
        topic,
        minutes,
        contents,
        subtopics: subtopics.map(({ title, minutes }) => ({ title, minutes })),
        summary: useSurvey ? teamSummary : null,
        instructions: instructions.trim(),
        rules,
      });
      if (!slides.length) throw new Error("The AI returned an empty deck. Try again.");
      const plan = slides.map(toDeckSlide);
      const theme = team.theme;
      const transition = themes[theme].transition;
      const id = `t${Date.now()}`;
      await putDeck(id, await buildDeck(plan, theme, transition, topic));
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
            transition,
            source: "generated",
            slides: plan.map((x) => ({ kind: x.kind, title: x.title, bullets: [], notes: x.notes, minutes: x.minutes })),
          },
          ...s.trainings,
        ],
      }));
      router.push(`/manager/training/edit/?id=${id}`);
    } catch (e) {
      setGenError(aiErrorMessage(e));
      setGenerating(false);
    }
  };

  return (
    <>
      <PageHeader title="New training" meta="Discussion slides for your team" back={{ href: "/manager/", label: "Overview" }} />
      <PageBody>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          <nav aria-label="Steps" className="lg:sticky lg:top-20">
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
            title={["Choose a topic", "Set the length", "Choose slide contents", "Plan the subtopics", "Instructions for the AI", "Review and generate"][step]}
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
                <fieldset className="flex flex-col divide-y divide-line rounded-md border border-line">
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

              {step === 1 && (
                <div className="flex max-w-md flex-col gap-4">
                  <label className="flex flex-col gap-3 text-sm">
                    <span className="flex items-baseline justify-between">
                      <span className="font-medium">Discussion length</span>
                      <span className="text-2xl font-semibold">{minutes} min</span>
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={30}
                      step={5}
                      value={minutes}
                      onChange={(e) => { setMinutes(Number(e.target.value)); resetSubs(null); }}
                      className="w-full accent-brand"
                    />
                    <span className="flex justify-between text-xs text-muted">
                      <span>5 min</span>
                      <span>30 min</span>
                    </span>
                  </label>
                  <div className="flex items-center justify-between border-t border-line pt-4 text-sm">
                    <span className="text-muted">Format</span>
                    <span className="font-medium">Discussion slides (.pptx)</span>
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
                    </label>
                  ))}
                </div>
              )}

              {step === 3 && (
                <div className="flex flex-col gap-3">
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
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
                    <input type="checkbox" className="h-5 w-5 accent-[#0842a0]" checked={useSurvey} onChange={(e) => setUseSurvey(e.target.checked)} />
                    Consider survey results in presentation design
                  </label>
                  <div className="rounded-xl bg-surface p-4">
                    <h3 className="mb-2 flex flex-wrap items-center justify-between gap-2 text-base font-medium">
                      Your team&apos;s AI rules
                      <Link href="/manager/goals/?settings=1" className="text-sm font-medium">
                        Edit in Team settings
                      </Link>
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
                  {[
                    ["Topic", topic],
                    ["Length", `${minutes} min`],
                    ["Format", "Discussion slides (.pptx)"],
                    ["Slide contents", contentOptions.filter((c) => contents.includes(c.id)).map((c) => c.label).join(", ")],
                    ["Subtopics", subtopics.map((s) => `${s.title} (${s.minutes} min)`).join(" · ")],
                    ["Theme", `${themes[team.theme].name} (team default, change it in the editor)`],
                    ["Instructions", instructions.trim() || "None"],
                    ["Survey results", useSurvey ? "Considered" : "Not used"],
                  ].map(([k, v]) => (
                    <div key={k} className="grid gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
                      <dt className="text-muted">{k}</dt>
                      <dd className="font-medium">{v}</dd>
                    </div>
                  ))}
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
                <Link href="/manager/" className={btn.secondary}>
                  Cancel
                </Link>
              ) : (
                <button type="button" className={btn.secondary} onClick={() => setStep(step - 1)}>
                  Back
                </button>
              )}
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
                <button type="button" className={btn.primary} disabled={generating || !topic || !subtopics.length} onClick={generate}>
                  <Icon name="sparkle" size={16} />
                  {generating ? "Generating slides…" : "Generate slides"}
                </button>
              )}
            </footer>
          </Panel>
        </div>
      </PageBody>
    </>
  );
}
