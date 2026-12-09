"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emptySurvey, useStore, type Survey } from "@/lib/store";
import { aiErrorMessage, AiCancelled, useAI, type CheckInAnalysis } from "@/lib/ai";
import { currentWeekStart, formatWeek, rollUpWeek, surveyWindow, type Goal } from "@/lib/data";
import { btn, inputCls, Modal } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { AiWait } from "@/components/AiWait";
import { HowAnswersAreUsed } from "@/components/HowAnswersAreUsed";

export default function SurveyPage() {
  const store = useStore();
  const router = useRouter();
  const { survey, goals, submittedThisWeek, update, managerProfile, team } = store;
  const { otherTeam, teammateResponses } = store.data;
  const otherTeamGoals = otherTeam.goals;
  const ai = useAI();
  const [reviewing, setReviewing] = useState(false);
  const [busy, setBusy] = useState<"review" | "submit" | null>(null);
  const [error, setError] = useState("");
  // Every goal and value needs a rating; after a submit with gaps, the
  // unrated ones are marked so they're easy to find.
  const [showMissing, setShowMissing] = useState(false);
  // The analysis and the exact answers it was made from, so an unchanged
  // survey isn't sent to the AI twice.
  const [analysis, setAnalysis] = useState<{ key: string; result: CheckInAnalysis } | null>(null);
  const manager = managerProfile.name.split(" ")[0];
  const [locked, setLocked] = useState(true);
  const justSubmitted = useRef(false); // heading to the thank-you page, not Home
  useEffect(() => {
    if (justSubmitted.current) return;
    if (submittedThisWeek || !surveyWindow(team).open) router.replace("/home/");
    else setLocked(false);
  }, [submittedThisWeek, team, router]);

  const set = (patch: Partial<Survey>) => update((s) => ({ ...s, survey: { ...s.survey, ...patch } }));
  const rate = (id: string, n: number) => {
    const ratings = { ...survey.ratings };
    if (ratings[id] === n) delete ratings[id];
    else ratings[id] = n;
    set({ ratings });
  };

  const activeGoals = goals.filter((g) => !g.archived);
  const answersKey = JSON.stringify([survey.wentWell, survey.couldBeBetter, survey.anythingElse, survey.ratings]);

  const analyze = async (): Promise<CheckInAnalysis | null> => {
    if (analysis?.key === answersKey) return analysis.result;
    try {
      const result = await ai.run("analyze", {
        answers: {
          wentWell: survey.wentWell,
          couldBeBetter: survey.couldBeBetter,
          issues: "",
          improvementNote: "",
          anythingElse: survey.anythingElse,
        },
        improvement: 0,
        goals: activeGoals.map((g) => `${g.title} (${g.kind === "goal" ? "goal" : "value"})`),
        names: [managerProfile.name, ...store.members.map((m) => m.name)],
      });
      setAnalysis({ key: answersKey, result });
      return result;
    } catch (e) {
      setError(e instanceof AiCancelled ? "Your survey needs the app passcode to be summarized." : aiErrorMessage(e));
      return null;
    }
  };

  const review = async () => {
    setError("");
    setBusy("review");
    const result = await analyze();
    setBusy(null);
    if (result) setReviewing(true);
  };

  const submit = async () => {
    setError("");
    const unrated = [...activeGoals, ...otherTeamGoals].filter((g) => survey.ratings[g.id] == null);
    if (unrated.length) {
      setReviewing(false);
      setShowMissing(true);
      // Teams with a missing rating open themselves; scroll once they have.
      setTimeout(() => document.getElementById(`row-${unrated[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
      return;
    }
    setBusy("submit");
    // The answers go to the AI once; only its summary and the numeric
    // ratings are kept. If the AI can't be reached, the answers stay here so
    // nothing is lost or saved anywhere else.
    const result = await analyze();
    setBusy(null);
    if (!result) {
      setReviewing(false);
      return;
    }
    justSubmitted.current = true;
    update((s) => {
      // The demo user's response is the last one needed this week: together
      // with the teammates' it makes this week's team summary and ratings.
      const week = rollUpWeek([{ ...result, ratings: s.survey.ratings }, ...teammateResponses], s.goals);
      return {
        ...s,
        survey: emptySurvey,
        mySurveys: [{ date: new Date().toISOString().slice(0, 10), analysis: result }, ...s.mySurveys].slice(0, 30),
        submittedThisWeek: true,
        responsesThisWeek: Math.min(s.members.length, s.responsesThisWeek + 1),
        weekSummary: week.summary,
        goals: week.goals,
      };
    });
    setAnalysis(null);
    setReviewing(false);
    router.push("/checkin/done/");
  };

  // The survey is reached from Home; once it's done or the window has
  // closed, Home shows where things stand instead.
  if (locked) return null;

  // Progress counts the required parts only: the two written questions and every rating.
  const ratingIds = [...activeGoals, ...otherTeamGoals].map((g) => g.id);
  const unratedCount = ratingIds.filter((id) => survey.ratings[id] == null).length;
  const required = 2 + ratingIds.length;
  const answered =
    (survey.wentWell.trim() ? 1 : 0) + (survey.couldBeBetter.trim() ? 1 : 0) + ratingIds.filter((id) => survey.ratings[id] != null).length;

  return (
    <>
    <div
      role="progressbar"
      aria-label="Survey progress"
      aria-valuemin={0}
      aria-valuemax={required}
      aria-valuenow={answered}
      aria-valuetext={`${answered} of ${required} answered`}
      className="sticky top-16 z-20 h-1.5 bg-brand-soft"
    >
      <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${(answered / required) * 100}%` }} />
    </div>
    <div className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-8">
      <div className="flex flex-col gap-1">
        <p className="text-base text-muted">Week of {formatWeek(currentWeekStart)} · closes {team.surveyCloses.replace(",", " at")}</p>
        <h1 className="text-h1 font-medium leading-tight tracking-tight">Weekly survey</h1>
        <p className="text-base text-muted">About 3 minutes.</p>
      </div>

      <section aria-labelledby="where-heading" className="flex flex-col gap-3">
        <div>
          <h2 id="where-heading" className="text-h3 font-medium">
            Where your answers go
          </h2>
          <p className="flex items-center gap-1.5 text-base text-muted">
            <Icon name="lock" size={16} />
            Anonymous. Please read this before you start.
          </p>
        </div>
        <HowAnswersAreUsed manager={manager} />
      </section>

      <section aria-labelledby="s-week" className="flex flex-col gap-5">
        <h2 id="s-week" className="text-h2 font-medium">
          This week
        </h2>
        <TextQuestion id="q-well" label="What went well this week?" value={survey.wentWell} onChange={(v) => set({ wentWell: v })} />
        <TextQuestion id="q-better" label="What could have gone better?" value={survey.couldBeBetter} onChange={(v) => set({ couldBeBetter: v })} />
      </section>

      <section aria-labelledby="s-team" className="flex flex-col gap-4">
        <div>
          <h2 id="s-team" className="text-h2 font-medium">
            How do you think the team is doing on these?
          </h2>
          <p className="text-base text-muted">Open each team and rate every one from 1 to 5. 1 = terrible, 5 = fantastic.</p>
        </div>
        <TeamRatings name={team.name} goals={activeGoals} ratings={survey.ratings} onRate={rate} showMissing={showMissing} />
        <TeamRatings name={otherTeam.name} goals={otherTeamGoals} ratings={survey.ratings} onRate={rate} showMissing={showMissing} />
      </section>

      <section aria-label="Anything else">
        <TextQuestion
          id="q-else"
          label="Anything else?"
          hint="Optional. Vent if you need to. This stays anonymous."
          value={survey.anythingElse}
          onChange={(v) => set({ anythingElse: v })}
        />
      </section>

      <div className="flex flex-col gap-3">
        {showMissing && unratedCount > 0 && (
          <p role="alert" className="rounded-xl bg-danger-soft p-4 text-base text-danger">
            Please rate every goal and value before you submit. {unratedCount} still {unratedCount === 1 ? "needs" : "need"} a rating.
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft p-4 text-base text-danger">
            {error} Your answers are still here.
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="button" className={`${btn.secondary} min-h-12 flex-1`} disabled={!!busy} onClick={review}>
            <Icon name="eye" size={20} />
            {busy === "review" ? "Summarizing…" : "Review summary"}
          </button>
          <button type="button" className={`${btn.primary} min-h-12 flex-1`} disabled={!!busy} onClick={submit}>
            {busy === "submit" ? "Submitting…" : "Submit survey"}
          </button>
        </div>
        {busy && <AiWait label="Summarizing your answers…" seconds={10} />}
      </div>

      <Modal open={reviewing} onClose={() => setReviewing(false)} title="Review before you send" wide>
        <div className="flex flex-col gap-2">
          <h3 className="text-h4 font-medium">Your summary</h3>
          <p className="rounded-xl border-l-4 border-brand bg-canvas px-4 py-3 text-base leading-relaxed shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">{analysis?.result.memberSummary}</p>
          <p className="text-sm text-muted">Only you see this version.</p>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-h4 font-medium">What happens when you submit</h3>
          <HowAnswersAreUsed manager={manager} />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className={`${btn.secondary} min-h-12 flex-1`} onClick={() => setReviewing(false)}>
            Edit answers
          </button>
          <button type="button" className={`${btn.primary} min-h-12 flex-1`} disabled={!!busy} onClick={submit}>
            {busy === "submit" ? "Submitting…" : "Submit survey"}
          </button>
        </div>
        {busy && <AiWait label="Summarizing your answers…" seconds={10} />}
      </Modal>
    </div>
    </>
  );
}

function TextQuestion({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-h4 font-medium">
        {label}
      </label>
      {hint && (
        <span id={`${id}-hint`} className="-mt-1 text-base text-muted">
          {hint}
        </span>
      )}
      <textarea
        id={id}
        rows={3}
        value={value}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={inputCls + " py-3"}
      />
    </div>
  );
}

function TeamRatings({
  name,
  goals,
  ratings,
  onRate,
  showMissing,
}: {
  name: string;
  goals: Goal[];
  ratings: Record<string, number>;
  onRate: (id: string, n: number) => void;
  showMissing: boolean;
}) {
  // Each team starts collapsed; its header shows how many are rated so far.
  const [open, setOpen] = useState(false);
  const done = goals.filter((g) => ratings[g.id] != null).length;
  const missing = done < goals.length;
  // After a submit with gaps, teams that still need ratings open themselves.
  useEffect(() => {
    if (showMissing && missing) setOpen(true);
  }, [showMissing, missing]);
  const listId = `team-${name.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div role="group" aria-label={name} className="rounded-2xl bg-canvas shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-5 py-3 text-left hover:bg-surface"
        >
          <span className="min-w-0 flex-1 text-h4 font-medium">{name}</span>
          <span
            className={
              "shrink-0 text-base font-medium " + (!missing ? "text-good" : showMissing ? "text-danger" : "text-muted")
            }
          >
            {!missing && <Icon name="check" size={16} className="mr-1 inline align-[-2px]" />}
            <span aria-hidden="true">
              {done}/{goals.length}
            </span>
            <span className="sr-only">
              , {done} of {goals.length} rated
            </span>
          </span>
          <Icon name="chevronDown" size={20} className={"shrink-0 transition-transform " + (open ? "rotate-180" : "")} />
        </button>
      </h3>
      <div id={listId} hidden={!open} className="border-t border-line px-5 py-2">
      <ul className="flex flex-col">
        {goals.map((g) => (
          <li
            key={g.id}
            id={`row-${g.id}`}
            className={
              "flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0 " +
              // Unrated after a submit attempt: a red outline around the row.
              (showMissing && ratings[g.id] == null ? "-mx-3 my-1 rounded-xl border-transparent px-3 outline-2 outline-danger" : "")
            }
          >
            <span className="min-w-0">
              <span className="block text-base font-medium" id={`r-${g.id}`}>
                {g.title}
              </span>
              <span className={"block text-sm font-medium " + (g.kind === "goal" ? "text-brand" : "text-value")}>{g.kind === "goal" ? "Goal" : "Value"}</span>
              {showMissing && ratings[g.id] == null && (
                <span className="mt-0.5 block text-sm font-medium text-danger">
                  Needs a rating
                </span>
              )}
            </span>
            <span role="group" aria-labelledby={`r-${g.id}`} className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => {
                const on = ratings[g.id] === n;
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    aria-label={`${n} of 5`}
                    onClick={() => onRate(g.id, n)}
                    className={
                      "h-11 w-11 rounded-full text-base font-medium transition-colors " +
                      (on ? "border-[3px] border-pop bg-canvas text-ink" : "bg-brand-soft text-brand-ink hover:bg-[#c2d7f7]")
                    }
                  >
                    {n}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      </div>
    </div>
  );
}
