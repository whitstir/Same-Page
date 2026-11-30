"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { formatDate, type Training } from "@/lib/data";
import { downloadTraining, useDeck } from "@/lib/deckStore";
import { btn, Modal, PageBody, PageHeader, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SlideRender } from "@/components/SlideRender";

export default function TrainingsPage() {
  const { trainings, team } = useStore();
  // Members only see a training after the discussion happened and the manager
  // approved sharing the slides.
  const past = trainings
    .filter((t) => t.status === "completed" && t.sharedWithTeam)
    .sort((a, b) => (b.discussionDate ?? "").localeCompare(a.discussionDate ?? ""));
  const [open, setOpen] = useState<Training | null>(null);
  const [i, setI] = useState(0);
  const [showNotes, setShowNotes] = useState(false); // stays on between slides and trainings

  return (
    <>
      <PageHeader title="Past trainings" meta="Slides from your team's discussions, shared by your manager" narrow />
      <PageBody narrow>
        <Panel bodyClassName="">
          {past.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted">No trainings have been shared yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {past.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                  <span className="flex h-10 w-10 flex-none items-center justify-center rounded-md bg-brand-soft text-brand-ink">
                    <Icon name="slides" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{t.topic}</span>
                    <span className="text-sm text-muted">
                      {formatDate(t.discussionDate)} · Product Design · {t.slides.length} slides
                    </span>
                  </span>
                  <span className="flex items-center gap-1">
                    <button type="button" className={btn.secondary} onClick={() => { setOpen(t); setI(0); }}>
                      View slides
                    </button>
                    <button
                      type="button"
                      className={btn.icon}
                      aria-label={`Download ${t.topic} as .pptx`}
                      title="Download .pptx"
                      onClick={() => downloadTraining(t, team.theme)}
                    >
                      <Icon name="download" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </PageBody>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.topic ?? ""} wide>
        {open && <Viewer t={open} i={i} setI={setI} showNotes={showNotes} setShowNotes={setShowNotes} />}
      </Modal>
    </>
  );
}

function Viewer({
  t,
  i,
  setI,
  showNotes,
  setShowNotes,
}: {
  t: Training;
  i: number;
  setI: (n: number) => void;
  showNotes: boolean;
  setShowNotes: (v: boolean) => void;
}) {
  const { team } = useStore();
  const deck = useDeck(t, team.theme);
  const count = deck.doc?.count ?? t.slides.length;
  const notes = deck.doc ? deck.doc.notes(i) : t.slides[i]?.notes ?? "";
  return (
    <>
      <SlideRender bytes={deck.bytes} index={i} video={deck.doc?.video(i)} label={deck.doc?.title(i)} />
      {deck.error && <p role="alert" className="text-sm text-danger">{deck.error}</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-2 self-start text-base">
        <input type="checkbox" className="h-5 w-5 accent-[#0842a0]" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} />
        Show notes
      </label>
      {showNotes && (
        <div className="rounded-xl bg-surface p-4">
          <h3 className="mb-1 text-base font-medium">Speaker notes</h3>
          <p className="whitespace-pre-line text-base text-muted">{notes || "No notes for this slide."}</p>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        {/* Hidden, not removed, on the first and last slide so the counter stays centered. */}
        <button type="button" className={btn.secondary + (i === 0 ? " invisible" : "")} disabled={i === 0} onClick={() => setI(i - 1)}>
          <Icon name="chevronLeft" size={16} />
          Previous
        </button>
        <span className="text-sm text-muted">
          {i + 1} / {count}
        </span>
        <button
          type="button"
          className={btn.secondary + (i === count - 1 ? " invisible" : "")}
          disabled={i === count - 1}
          onClick={() => setI(i + 1)}
        >
          Next
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </>
  );
}
