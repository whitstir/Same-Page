"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { currentWeekStart, formatDate, formatDateTime, formatWeek, surveyWindow, type SurveyWindow } from "@/lib/data";
import { ButtonLink, PageBody, PageHeader, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { PastTrainings } from "@/components/PastTrainings";

// The member's one page: this week's survey (open, locked, or done) with
// past trainings below.
export default function HomePage() {
  const { team, memberProfile, submittedThisWeek, mySurveys } = useStore();
  // The window depends on the clock, so it's worked out in the browser only.
  const [win, setWin] = useState<SurveyWindow | null>(null);
  useEffect(() => {
    const tick = () => setWin(surveyWindow(team));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [team]);

  const first = memberProfile.name.split(" ")[0];
  const teamName = memberProfile.teams.map((t) => t.name).join(", ") || team.name;

  return (
    <>
      <PageHeader title={`Hi, ${first}`} meta={teamName} narrow />
      <PageBody narrow className="gap-8">
        <Panel title="Weekly survey">
          {!win ? (
            <div className="h-24" />
          ) : submittedThisWeek ? (
            <DoneTimeline win={win} submitted={mySurveys[0]?.date} />
          ) : win.open ? (
            <OpenSurvey closes={team.surveyCloses.replace(",", " at")} />
          ) : (
            <Locked nextOpen={win.nextOpen} />
          )}
        </Panel>
        <PastTrainings />
      </PageBody>
    </>
  );
}

function OpenSurvey({ closes }: { closes: string }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-pop text-pop-ink">
          <Icon name="checkCircle" size={24} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-h3 font-medium leading-snug">This week&apos;s survey is open</p>
          <p className="text-base text-muted">Week of {formatWeek(currentWeekStart)}</p>
        </div>
      </div>
      <p className="text-base text-muted">About 5 minutes. Your answers are anonymous. Closes {closes}.</p>
      <ButtonLink href="/checkin/" className="self-stretch sm:self-start">
        Start survey
        <Icon name="chevronRight" size={20} />
      </ButtonLink>
    </div>
  );
}

function Locked({ nextOpen }: { nextOpen: Date }) {
  const day = nextOpen.toLocaleDateString("en-US", { weekday: "long" });
  return (
    <div className="flex items-start gap-4">
      <span aria-hidden="true" className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-brand-soft text-brand-ink">
        <Icon name="lock" size={24} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-h3 font-medium leading-snug">Survey locked until {day}</p>
        <p className="text-base text-muted">The next survey opens {formatDateTime(nextOpen)}.</p>
      </div>
    </div>
  );
}

type Step = { title: string; when: string; detail?: string; status: "done" | "current" | "next" };

// After submitting: where this week's survey is, with the current step highlighted.
function DoneTimeline({ win, submitted }: { win: SurveyWindow; submitted?: string }) {
  const steps: Step[] = [
    { title: "You submitted your survey", when: submitted ? formatDate(submitted) : "This week", status: "done" },
    win.open
      ? {
          title: "Collecting your team's answers",
          when: `Until ${formatDateTime(win.closes)}`,
          detail: "Your answers are combined with your team's, anonymously.",
          status: "current",
        }
      : { title: "Your team's answers are in", when: "Survey closed", status: "done" },
    { title: "Next survey opens", when: formatDateTime(win.nextOpen), status: win.open ? "next" : "current" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <p className="text-h3 font-medium leading-snug">Done for this week</p>
      <ol className="flex flex-col">
        {steps.map((st, i) => {
          const last = i === steps.length - 1;
          return (
            <li key={st.title} className="flex gap-4" aria-current={st.status === "current" ? "step" : undefined}>
              <div aria-hidden="true" className="flex w-8 flex-none flex-col items-center">
                {st.status === "done" ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-white">
                    <Icon name="check" size={18} />
                  </span>
                ) : st.status === "current" ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-pop ring-4 ring-[#f6d9c2]">
                    <span className="h-2.5 w-2.5 rounded-full bg-white" />
                  </span>
                ) : (
                  <span className="h-8 w-8 rounded-full border-2 border-line-strong bg-field" />
                )}
                {!last && <span className={"my-1 w-0.5 flex-1 rounded-full " + (st.status === "done" ? "bg-brand" : "bg-line-strong")} />}
              </div>
              <div className={"flex min-w-0 flex-col pt-0.5 " + (last ? "" : "pb-6")}>
                {st.status === "current" && (
                  <span className="mb-1 self-start rounded-full bg-pop px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-pop-ink">Now</span>
                )}
                <span className={"text-base " + (st.status === "next" ? "text-muted" : "font-medium")}>
                  {st.title}
                  {st.status === "done" && <span className="sr-only"> (done)</span>}
                </span>
                <span className={"text-sm " + (st.status === "current" ? "font-medium text-pop" : "text-muted")}>{st.when}</span>
                {st.detail && <span className="mt-1 text-sm text-muted">{st.detail}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
