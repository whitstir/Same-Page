"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Training } from "@/lib/data";
import { deleteDeck, downloadTraining } from "@/lib/deckStore";
import { btn, ConfirmDelete } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { TrainingSteps } from "@/components/TrainingSteps";

// Trainings with their progress and next action (schedule, mark done, share),
// plus edit, download and delete. On Overview and the Trainings tab.
export function TrainingRows({ list, onView }: { list: Training[]; onView?: (t: Training) => void }) {
  const { updateTraining, remove, team } = useStore();
  const [deleting, setDeleting] = useState<Training | null>(null);

  return (
    <>
      <ul>
        {list.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
            <span className="flex min-w-0 flex-[1_1_16rem] flex-col items-start gap-1">
              <span className="text-h4 font-medium">{t.topic}</span>
              <TrainingSteps t={t} compact />
            </span>
            <span className="flex flex-wrap items-center gap-1">
              {t.status === "draft" && (
                <Link href={`/manager/training/edit/?id=${t.id}`} className={btn.secondary}>
                  Continue revising
                </Link>
              )}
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
              {onView && t.status === "completed" && (
                <button type="button" className={btn.ghost} onClick={() => onView(t)} aria-label={`View slides for ${t.topic}`}>
                  View
                </button>
              )}
              {t.status !== "draft" && (
                <Link href={`/manager/training/edit/?id=${t.id}`} className={btn.ghost} aria-label={`Edit ${t.topic}`}>
                  Edit
                </Link>
              )}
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
    </>
  );
}
