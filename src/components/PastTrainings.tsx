"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { formatDate, type Training } from "@/lib/data";
import { downloadTraining, useDeck } from "@/lib/deckStore";
import { btn, Modal, Panel } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { SlideRender } from "@/components/SlideRender";

// Trainings the team has discussed and the manager shared, newest first, with
// a slide viewer. Shown on the member Home page.
export function PastTrainings() {
  const { trainings } = useStore();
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
      <Panel title="Past trainings" subtitle="Slides from your team's discussions" bodyClassName="">
        {past.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted">No trainings have been shared yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {past.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(t);
                    setI(0);
                  }}
                  className="flex w-full items-center gap-4 px-5 py-3.5 text-left hover:bg-subtle"
                >
                  <span aria-hidden="true" className="flex h-10 w-10 flex-none items-center justify-center rounded-md bg-brand-soft text-brand-ink">
                    <Icon name="slides" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{t.topic}</span>
                    <span className="text-sm text-muted">
                      {formatDate(t.discussionDate)} · {t.slides.length} slides
                    </span>
                  </span>
                  <Icon name="chevronRight" size={20} className="text-muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.topic ?? ""} wide>
        {open && <Viewer t={open} i={i} setI={setI} showNotes={showNotes} setShowNotes={setShowNotes} onFinish={() => setOpen(null)} />}
      </Modal>
    </>
  );
}

// Steps through a training's slides, with its speaker notes. Also used on
// the manager's Trainings tab.
export function SlideViewerDialog({ t, onClose }: { t: Training | null; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  if ((t?.id ?? null) !== shown) {
    setShown(t?.id ?? null);
    setI(0);
  }
  return (
    <Modal open={!!t} onClose={onClose} title={t?.topic ?? ""} wide>
      {t && <Viewer t={t} i={i} setI={setI} showNotes={showNotes} setShowNotes={setShowNotes} onFinish={onClose} />}
    </Modal>
  );
}

function Viewer({
  t,
  i,
  setI,
  showNotes,
  setShowNotes,
  onFinish,
}: {
  t: Training;
  i: number;
  setI: (n: number) => void;
  showNotes: boolean;
  setShowNotes: (v: boolean) => void;
  onFinish: () => void;
}) {
  const { team } = useStore();
  const deck = useDeck(t, team.theme);
  const count = deck.doc?.count ?? t.slides.length;
  const notes = deck.doc ? deck.doc.notes(i) : t.slides[i]?.notes ?? "";
  return (
    <>
      <SlideRender bytes={deck.bytes} index={i} video={deck.doc?.video(i)} label={deck.doc?.title(i)} />
      {deck.error && <p role="alert" className="text-sm text-danger">{deck.error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
        <input type="checkbox" className="h-5 w-5 accent-[#0842a0]" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} />
        Show speaker notes
      </label>
      <button type="button" className={btn.secondary} onClick={() => downloadTraining(t, team.theme)}>
        <Icon name="download" size={18} />
        Download .pptx
      </button>
      </div>
      {showNotes && (
        <div className="rounded-xl bg-surface p-4">
          <h3 className="mb-1 text-base font-medium">Speaker notes</h3>
          <p className="whitespace-pre-line text-base text-muted">{notes || "No notes for this slide."}</p>
        </div>
      )}
      {/* Pinned to the bottom of the dialog so Next and Finish are always in
          view, even with long speaker notes or on a short screen. */}
      <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex items-center justify-between gap-2 border-t border-line bg-field px-6 py-3">
        {/* Previous is hidden, not removed, on the first slide so the counter stays centered. */}
        <button type="button" className={btn.secondary + (i === 0 ? " invisible" : "")} disabled={i === 0} onClick={() => setI(i - 1)}>
          <Icon name="chevronLeft" size={16} />
          Previous
        </button>
        <span className="text-sm text-muted">
          {i + 1} / {count}
        </span>
        {i < count - 1 ? (
          <button type="button" className={btn.secondary} onClick={() => setI(i + 1)}>
            Next
            <Icon name="chevronRight" size={16} />
          </button>
        ) : (
          // The last slide closes the viewer.
          <button type="button" className={btn.primary} onClick={onFinish}>
            <Icon name="check" size={16} />
            Finish
          </button>
        )}
      </div>
    </>
  );
}
