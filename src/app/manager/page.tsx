"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { formatDate, teamSummary, weeklySummaries, type Training } from "@/lib/data";
import { deleteDeck, downloadTraining } from "@/lib/deckStore";
import { btn, ButtonLink, ConfirmDelete, Modal, PageBody, PageHeader, Panel, ShowMore, Tag, useShowMore } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { TrainingSteps } from "@/components/TrainingSteps";

function status(t: Training) {
  if (t.status === "draft") return <Tag>Draft</Tag>;
  if (t.status === "published") return <Tag tone="info">Scheduled · {formatDate(t.discussionDate)}</Tag>;
  if (t.sharedWithTeam) return <Tag tone="good">Shared with team</Tag>;
  return <Tag tone="warn">Ready to share</Tag>;
}

export default function Overview() {
  const { members, goals, trainings, responsesThisWeek, team, update } = useStore();
  const total = members.length;
  const unlocked = responsesThisWeek >= 3;
  const next = trainings
    .filter((t) => t.status === "published" && t.discussionDate)
    .sort((a, b) => (a.discussionDate ?? "").localeCompare(b.discussionDate ?? ""))[0];
  const rated = goals.filter((g) => !g.archived && g.history.length);
  const lowest = [...rated].sort((a, b) => a.history[a.history.length - 1] - b.history[b.history.length - 1])[0];

  if (!team.name) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
        <h1 className="text-h1 font-medium">You don&apos;t have a team yet</h1>
        <p className="text-base text-muted">Create one to set goals and send the weekly survey.</p>
        <button
          type="button"
          className={btn.primary}
          onClick={() => update((s) => ({ ...s, team: { ...s.team, name: "New team" } }))}
        >
          <Icon name="plus" size={18} />
          Create team
        </button>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={team.name}
        meta="Week of Nov 16"
        actions={
          <ButtonLink href="/manager/training/new/">
            <Icon name="plus" size={18} />
            New training
          </ButtonLink>
        }
      />
      <PageBody>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="flex flex-col gap-2 rounded-2xl bg-surface p-5">
            <span className="text-base text-muted">This week&apos;s survey</span>
            <span className="text-h2 font-medium leading-tight">
              {responsesThisWeek} <span className="text-h4 font-normal text-muted">of {total} responded</span>
            </span>
            <div
              role="progressbar"
              aria-label="Survey responses"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={responsesThisWeek}
              className="h-2 overflow-hidden rounded-full bg-brand-soft"
            >
              <div className="h-2 rounded-full bg-accent" style={{ width: `${total ? (responsesThisWeek / total) * 100 : 0}%` }} />
            </div>
            <span className="text-base text-muted">Closes {team.surveyCloses.replace(",", " at")}</span>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-surface p-5">
            <span className="text-base text-muted">Next discussion</span>
            <span className="text-h3 font-medium leading-tight">{next ? formatDate(next.discussionDate) : "None scheduled"}</span>
            <span className="text-base text-muted">{next ? `${next.topic} · ${next.minutes} min` : "Create a training to schedule one"}</span>
          </div>
          <div className="flex flex-col gap-2 rounded-2xl bg-surface p-5">
            <span className="text-base text-muted">Lowest rated</span>
            <span className="text-h3 font-medium leading-tight">{lowest ? lowest.title : "No ratings yet"}</span>
            {lowest && (
              // Same Goal (blue) / Value (purple) label as the survey and Team Goals.
              <span className={"-mt-1 text-sm font-medium " + (lowest.kind === "goal" ? "text-brand" : "text-value")}>
                {lowest.kind === "goal" ? "Goal" : "Value"}
              </span>
            )}
            <span className="text-base text-muted">
              {lowest && <>{lowest.history[lowest.history.length - 1].toFixed(1)} of 5 · </>}
              <Link href="/manager/goals/">See Team Ratings</Link>
            </span>
          </div>
        </div>

        <Panel
          title="Team summary"
          subtitle={unlocked ? `From ${responsesThisWeek} anonymous responses` : "Anonymous"}
          actions={
            <span className="inline-flex items-center gap-1.5 text-sm text-muted">
              <Icon name="lock" size={16} />
              Shown at 3+ responses
            </span>
          }
          bodyClassName="flex flex-col gap-3 p-5"
        >
          {unlocked ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-h4">
                  <span className="font-medium">Top need this week:</span> {teamSummary.topNeed}
                </p>
                <ButtonLink href="/manager/training/new/" variant="secondary">
                  Build a training
                </ButtonLink>
              </div>
              <details className="group">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full text-base font-medium text-brand">
                  <Icon name="chevronRight" size={18} className="transition-transform group-open:rotate-90" />
                  Show wins, friction and issues
                </summary>
                <div className="mt-2 grid gap-0.5 overflow-hidden rounded-xl md:grid-cols-3">
                  <SummaryList title="Wins" items={teamSummary.wins} />
                  <SummaryList title="Friction" items={teamSummary.friction} />
                  <SummaryList title="Issues raised" items={teamSummary.issues} />
                </div>
              </details>
              <PastWeeks />
            </>
          ) : (
            <>
              <LockedSummary responses={responsesThisWeek} />
              <PastWeeks />
            </>
          )}
        </Panel>

        <TrainingsPanel />
      </PageBody>
    </>
  );
}

function TrainingsPanel() {
  const { trainings, updateTraining, remove, team } = useStore();
  const paging = useShowMore(trainings.length);
  const [deleting, setDeleting] = useState<Training | null>(null);
  const [viewAll, setViewAll] = useState(false);

  return (
    <Panel
      title="Trainings"
      actions={
        <button type="button" className={btn.ghost + " underline underline-offset-[3px]"} onClick={() => setViewAll(true)}>
          View all trainings
        </button>
      }
      bodyClassName=""
    >
      {trainings.length === 0 && <p className="px-5 py-5 text-base text-muted">No trainings yet.</p>}
      <ul>
        {trainings.slice(0, paging.visible).map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
            <span className="flex min-w-0 flex-[1_1_16rem] flex-col items-start gap-1">
              <span className="text-h4 font-medium">{t.topic}</span>
              <TrainingSteps t={t} compact />
            </span>
            <span className="flex flex-wrap items-center gap-1">
              {t.status === "published" && (
                <button type="button" className={btn.secondary} onClick={() => updateTraining(t.id, (x) => ({ ...x, status: "completed" }))}>
                  Mark discussion done
                </button>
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
              <Link href={`/manager/training/edit/?id=${t.id}`} className={btn.ghost} aria-label={`Edit ${t.topic}`}>
                Edit
              </Link>
              <button type="button" onClick={() => downloadTraining(t, team.theme)} aria-label={`Download ${t.topic} as PowerPoint`} title="Download .pptx" className={btn.icon}>
                <Icon name="download" size={20} />
              </button>
              <button type="button" onClick={() => setDeleting(t)} aria-label={`Delete ${t.topic}`} title="Delete" className={btn.icon}>
                <Icon name="trash" size={20} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      <ShowMore more={paging.more} noun={["training", "trainings"]} onMore={paging.showMore} canFewer={paging.canFewer} onFewer={paging.showFewer} />

      <Modal open={viewAll} onClose={() => setViewAll(false)} title="All trainings" wide>
        <ul className="flex max-h-[60vh] flex-col overflow-y-auto rounded-2xl bg-surface">
          {trainings.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
              <span className="min-w-0 flex-1 text-base font-medium">{t.topic}</span>
              {status(t)}
              <Link href={`/manager/training/edit/?id=${t.id}`} className={btn.ghost} aria-label={`Edit ${t.topic}`}>
                Edit
              </Link>
            </li>
          ))}
        </ul>
        <button type="button" className={btn.primary + " self-end"} onClick={() => setViewAll(false)}>
          Close
        </button>
      </Modal>

      <ConfirmDelete
        open={!!deleting}
        title={`Delete "${deleting?.topic}"?`}
        body="The slides, speaker notes and discussion date will be permanently deleted. Members lose access if it was shared."
        action="Delete training"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const t = deleting!;
          setDeleting(null);
          deleteDeck(t.id).catch(() => {});
          remove(`"${t.topic}" permanently deleted`, (s) => ({ ...s, trainings: s.trainings.filter((x) => x.id !== t.id) }));
        }}
      />
    </Panel>
  );
}

function SummaryList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="bg-canvas p-4">
      <h3 className="mb-2 text-base font-medium">{title}</h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-base leading-relaxed">
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

// Earlier weeks' team summaries under this week's, newest first, 3 at a time.
function PastWeeks() {
  const past = weeklySummaries.slice(1);
  const paging = useShowMore(past.length);
  if (!past.length) return null;
  return (
    <section aria-labelledby="h-past-weeks" className="mt-2 flex flex-col gap-2 border-t-2 border-canvas pt-4">
      <h3 id="h-past-weeks" className="text-h4 font-medium">
        Past weeks
      </h3>
      <ul className="flex flex-col overflow-hidden rounded-xl">
        {past.slice(0, paging.visible).map((w) => (
          <li key={w.week} className="border-t-2 border-surface bg-canvas px-4 py-3 first:border-t-0">
            <p className="text-sm text-muted">Week of {w.week}</p>
            <p className="text-base">
              <span className="font-medium">Top need:</span> {w.topNeed}
            </p>
            <details className="group">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full text-base font-medium text-brand">
                <Icon name="chevronRight" size={18} className="transition-transform group-open:rotate-90" />
                Show wins, friction and issues
              </summary>
              <div className="mt-2 grid gap-0.5 overflow-hidden rounded-xl md:grid-cols-3">
                <SummaryList title="Wins" items={w.wins} />
                <SummaryList title="Friction" items={w.friction} />
                <SummaryList title="Issues raised" items={w.issues} />
              </div>
            </details>
          </li>
        ))}
      </ul>
      <ShowMore more={paging.more} noun={["week", "weeks"]} onMore={paging.showMore} canFewer={paging.canFewer} onFewer={paging.showFewer} />
    </section>
  );
}

// Shown in place of this week's summary until enough members respond. The
// shapes behind the overlay are placeholders, never the real answers, so a
// low count can't leak anything.
function LockedSummary({ responses, needed = 3 }: { responses: number; needed?: number }) {
  const left = Math.max(needed - responses, 0);
  return (
    <div className="relative min-h-56 overflow-hidden rounded-xl">
      <div aria-hidden="true" className="flex flex-col gap-3 py-2 opacity-60 blur-[3px] select-none">
        <div className="flex items-center justify-between gap-3">
          <div className="h-5 w-2/3 rounded-full bg-subtle" />
          <div className="h-11 w-40 rounded-full bg-brand-soft" />
        </div>
        <div className="h-4 w-1/3 rounded-full bg-subtle" />
        <div className="grid gap-2 md:grid-cols-3">
          <div className="h-20 rounded-xl bg-canvas" />
          <div className="h-20 rounded-xl bg-canvas" />
          <div className="h-20 rounded-xl bg-canvas" />
        </div>
      </div>
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div role="status" className="flex max-w-md flex-col items-center gap-2 rounded-2xl bg-canvas px-6 py-5 text-center shadow-[0_1px_3px_rgba(60,64,67,0.25),0_4px_12px_rgba(60,64,67,0.15)]">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
            <Icon name="lock" size={22} />
          </span>
          <p className="text-h4 font-medium">Needs more responses</p>
          <p className="text-base text-muted">
            This week&apos;s summary unlocks once at least {needed} members respond, so no one&apos;s answers can be singled out.{" "}
            {responses} so far, {left} more to go.
          </p>
        </div>
      </div>
    </div>
  );
}
