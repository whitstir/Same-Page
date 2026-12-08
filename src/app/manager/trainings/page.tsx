"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { formatDate, setupTopic, type Training, type TrainingSetup } from "@/lib/data";
import { btn, ButtonLink, ConfirmDelete, PageBody, PageHeader, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { TrainingRows } from "@/components/TrainingList";
import { SlideViewerDialog } from "@/components/PastTrainings";

const wizardSteps = ["Topic", "Length", "Slide contents", "Subtopics", "Instructions", "Review"];

// The Trainings tab: every training, so opening the tab doesn't start a new
// one. Drafts first (including ones saved before any slides were made), then
// scheduled discussions, then past ones.
export default function Trainings() {
  const { trainings, setups } = useStore();
  const [viewing, setViewing] = useState<Training | null>(null);
  const drafts = trainings.filter((t) => t.status === "draft");
  const scheduled = trainings
    .filter((t) => t.status === "published")
    .sort((a, b) => (a.discussionDate ?? "9").localeCompare(b.discussionDate ?? "9"));
  const past = trainings
    .filter((t) => t.status === "completed")
    .sort((a, b) => (b.discussionDate ?? "").localeCompare(a.discussionDate ?? ""));
  const savedSetups = [...setups].sort((a, b) => b.savedAt.localeCompare(a.savedAt));

  return (
    <>
      <PageHeader
        title="Trainings"
        meta="Discussion slides for your team, from first draft to shared"
        actions={
          <ButtonLink href="/manager/training/new/">
            <Icon name="plus" size={18} />
            New training
          </ButtonLink>
        }
      />
      <PageBody>
        <Panel title="Drafts" subtitle="Pick up where you left off" bodyClassName="">
          {savedSetups.length === 0 && drafts.length === 0 ? (
            <p className="px-5 py-5 text-base text-muted">
              No drafts. <Link href="/manager/training/new/">Start a new training</Link>
            </p>
          ) : (
            <>
              {savedSetups.length > 0 && <SetupRows list={savedSetups} />}
              {savedSetups.length > 0 && drafts.length > 0 && <div className="border-t-2 border-canvas" />}
              <TrainingRows list={drafts} />
            </>
          )}
        </Panel>

        <Panel title="Scheduled" subtitle="Upcoming team discussions" bodyClassName="">
          {scheduled.length === 0 ? <p className="px-5 py-5 text-base text-muted">Nothing scheduled.</p> : <TrainingRows list={scheduled} />}
        </Panel>

        <Panel title="Past trainings" subtitle="Discussions your team has had, newest first" bodyClassName="">
          {past.length === 0 ? (
            <p className="px-5 py-5 text-base text-muted">No past trainings yet. They show up here once you mark a discussion done.</p>
          ) : (
            <TrainingRows list={past} onView={setViewing} />
          )}
        </Panel>
      </PageBody>
      <SlideViewerDialog t={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

// Trainings saved partway through the wizard, before slides were generated.
function SetupRows({ list }: { list: TrainingSetup[] }) {
  const { remove } = useStore();
  const [deleting, setDeleting] = useState<TrainingSetup | null>(null);
  return (
    <>
      <ul>
        {list.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
            <span className="flex min-w-0 flex-[1_1_16rem] flex-col items-start gap-1">
              <span className="text-h4 font-medium">{setupTopic(d)}</span>
              <span className="flex items-center gap-2 text-sm text-muted">
                <span aria-hidden="true" className="flex gap-1">
                  {[0, 1, 2, 3].map((k) => (
                    <span key={k} className={"h-1.5 w-5 rounded-full " + (k === 0 ? "bg-accent" : "bg-brand-soft")} />
                  ))}
                </span>
                <span>
                  <span className="font-medium text-ink">Design</span> · {wizardSteps[d.step]} step · saved {formatDate(d.savedAt.slice(0, 10))}
                </span>
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-1">
              <Link href={`/manager/training/new/?draft=${d.id}`} className={btn.secondary}>
                Continue
              </Link>
              <button type="button" onClick={() => setDeleting(d)} aria-label={`Delete ${setupTopic(d)}`} title="Delete" className={btn.icon}>
                <Icon name="trash" size={20} />
              </button>
            </span>
          </li>
        ))}
      </ul>
      <ConfirmDelete
        open={!!deleting}
        title={`Delete "${deleting ? setupTopic(deleting) : ""}"?`}
        body="This draft has no slides yet. Your topic, outline and instructions for it will be permanently deleted."
        action="Delete draft"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const d = deleting!;
          setDeleting(null);
          remove(`"${setupTopic(d)}" permanently deleted`, (s) => ({ ...s, setups: s.setups.filter((x) => x.id !== d.id) }));
        }}
      />
    </>
  );
}
