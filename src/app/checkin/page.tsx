"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { emptySurvey, useStore, type Survey } from "@/lib/store";
import { aiErrorMessage, AiCancelled, useAI, type CheckInAnalysis } from "@/lib/ai";
import type { Goal } from "@/lib/data";
import { btn, ButtonLink, inputCls, Modal, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { HowAnswersAreUsed } from "@/components/HowAnswersAreUsed";

const otherTeamGoals: Goal[] = [{ id: "ls1", kind: "goal", title: "Hit the Feb 1 date", description: "", history: [] }];

export default function SurveyPage() {
  const store = useStore();
  const router = useRouter();
  const { survey, goals, submittedThisWeek, update, managerProfile, team } = store;
  const ai = useAI();
  const [reviewing, setReviewing] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [busy, setBusy] = useState<"review" | "submit" | null>(null);
  const [error, setError] = useState("");
  // The analysis and the exact answers it was made from, so an unchanged
  // survey isn't sent to the AI twice.
  const [analysis, setAnalysis] = useState<{ key: string; result: CheckInAnalysis } | null>(null);
  const manager = managerProfile.name.split(" ")[0];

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
    update((s) => ({
      ...s,
      survey: emptySurvey,
      mySurveys: [{ date: new Date().toISOString().slice(0, 10), analysis: result }, ...s.mySurveys].slice(0, 30),
      submittedThisWeek: true,
      responsesThisWeek: Math.min(s.members.length, s.responsesThisWeek + 1),
    }));
    setAnalysis(null);
    setReviewing(false);
    router.push("/checkin/done/");
  };

  if (submittedThisWeek) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-160px)] max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <Icon name="checkCircle" size={44} className="text-brand" />
        <h1 className="text-2xl font-medium">You&apos;ve completed this week&apos;s survey</h1>
        <p className="text-base text-muted">The next one opens {team.surveyOpens.replace(",", " at")}.</p>
        <ButtonLink href="/trainings/" variant="secondary" className="mt-2">
          View past trainings
        </ButtonLink>
      </div>
    );
  }

  const rated = Object.keys(survey.ratings).length;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-1">
        <p className="text-base text-muted">Week of Nov 16 · closes {team.surveyCloses.replace(",", " at")}</p>
        <h1 className="text-[2rem] font-medium leading-tight tracking-tight">Weekly survey</h1>
        <p className="text-base text-muted">About 3 minutes, all on one page.</p>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-brand-wash px-4 py-3 text-base text-brand-ink">
        <Icon name="lock" size={18} />
        Anonymous.
        <button type="button" onClick={() => setExplaining(true)} className="min-h-11 font-medium text-brand underline underline-offset-[3px]">
          How your answers reach {manager}
        </button>
      </p>

      <Panel title="This week" bodyClassName="flex flex-col gap-5 p-5 pt-3">
        <TextQuestion id="q-well" label="What went well this week?" value={survey.wentWell} onChange={(v) => set({ wentWell: v })} />
        <TextQuestion id="q-better" label="What could have gone better?" value={survey.couldBeBetter} onChange={(v) => set({ couldBeBetter: v })} />
      </Panel>

      <Panel
        title="How did the team do?"
        subtitle="Tap a number. 1 = not yet, 5 = consistently. Skip any you're unsure about."
        bodyClassName="flex flex-col gap-0.5 pt-3"
      >
        <TeamRatings name={team.name} goals={activeGoals} ratings={survey.ratings} onRate={rate} />
        <TeamRatings name="Launch squad" goals={otherTeamGoals} ratings={survey.ratings} onRate={rate} />
      </Panel>

      <Panel bodyClassName="p-5">
        <TextQuestion
          id="q-else"
          label="Anything else?"
          hint="Optional. Vent if you need to. This stays anonymous."
          value={survey.anythingElse}
          onChange={(v) => set({ anythingElse: v })}
        />
      </Panel>

      <div className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="rounded-xl bg-danger-soft p-4 text-base text-danger">
            {error} Your answers are still here.
          </p>
        )}
        <p className="text-base text-muted" aria-live="polite">
          {rated} of {activeGoals.length + otherTeamGoals.length} rated
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <button type="button" className={`${btn.secondary} min-h-12 flex-1`} disabled={!!busy} onClick={review}>
            <Icon name="eye" size={20} />
            {busy === "review" ? "Summarizing…" : "Review summary"}
          </button>
          <button type="button" className={`${btn.primary} min-h-12 flex-1`} disabled={!!busy} onClick={submit}>
            {busy === "submit" ? "Submitting…" : "Submit survey"}
          </button>
        </div>
      </div>

      <Modal open={explaining} onClose={() => setExplaining(false)} title={`How your answers reach ${manager}`} wide>
        <HowAnswersAreUsed manager={manager} />
        <button type="button" className={`${btn.primary} self-end`} onClick={() => setExplaining(false)}>
          Got it
        </button>
      </Modal>

      <Modal open={reviewing} onClose={() => setReviewing(false)} title="Review before you send" wide>
        <div className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">Your summary</h3>
          <p className="rounded-xl bg-brand-wash px-4 py-3 text-base leading-relaxed">{analysis?.result.memberSummary}</p>
          <p className="text-sm text-muted">Only you see this version.</p>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="text-lg font-medium">What happens when you submit</h3>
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
      </Modal>
    </div>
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
      <label htmlFor={id} className="text-lg font-medium">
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
}: {
  name: string;
  goals: Goal[];
  ratings: Record<string, number>;
  onRate: (id: string, n: number) => void;
}) {
  return (
    <div role="group" aria-label={name}>
      <h3 className="bg-subtle px-5 py-2 text-base font-medium">{name}</h3>
      <ul className="flex flex-col gap-0.5">
        {goals.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-canvas px-5 py-3">
            <span className="min-w-0">
              <span className="block text-base font-medium" id={`r-${g.id}`}>
                {g.title}
              </span>
              <span className="block text-sm text-muted">{g.kind === "goal" ? "Goal" : "Value"}</span>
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
                      (on ? "bg-brand text-white" : "bg-brand-soft text-brand-ink hover:bg-[#c2d7f7]")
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
  );
}
