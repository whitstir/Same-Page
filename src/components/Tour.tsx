"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { btn } from "./ui";

export type TourStop = { target: string; text: string };

// A short guided tour: a card beside each highlighted part of the page.
// Targets are matched by their data-tour attribute.
export function Tour({ stops: all, open, onClose }: { stops: TourStop[]; open: boolean; onClose: () => void }) {
  const [k, setK] = useState(0);
  // Skip stops whose target isn't on the page right now (e.g. Schedule after scheduling).
  const [stops, setStops] = useState<TourStop[]>(all);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const stop = stops[k];

  useEffect(() => {
    if (!open) return;
    setStops(all.filter((s) => document.querySelector(`[data-tour="${s.target}"]`)));
    setK(0);
  }, [open, all]);

  const place = useCallback(() => {
    if (!open || !stop) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${stop.target}"]`);
    const c = card.current;
    if (!el || !c) return;
    const r = el.getBoundingClientRect();
    const w = c.offsetWidth;
    const h = c.offsetHeight;
    const gap = 12;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const clampX = (x: number) => Math.min(Math.max(gap, x), vw - w - gap);
    const clampY = (y: number) => Math.min(Math.max(gap, y), vh - h - gap);
    // Below, then above; a tall target (like the slide list) gets the card beside it.
    if (r.bottom + gap + h < vh) setPos({ top: r.bottom + gap, left: clampX(r.left + r.width / 2 - w / 2) });
    else if (r.top - gap - h > gap) setPos({ top: r.top - gap - h, left: clampX(r.left + r.width / 2 - w / 2) });
    else if (r.right + gap + w < vw) setPos({ top: clampY(Math.max(r.top, 0) + 40), left: r.right + gap });
    else setPos({ top: clampY(Math.max(r.top, 0) + 40), left: clampX(r.left - gap - w) });
  }, [open, stop]);

  // Highlight the target and bring it into view.
  useLayoutEffect(() => {
    if (!open || !stop) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${stop.target}"]`);
    // Only scroll when the target's top isn't already on screen, and then just
    // far enough to show it (tall targets like the slide list stay put).
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 72 || r.top > window.innerHeight - 160) window.scrollBy({ top: r.top - 120, behavior: "instant" as ScrollBehavior });
    }
    el?.classList.add("tour-target");
    place();
    card.current?.focus({ preventScroll: true });
    return () => el?.classList.remove("tour-target");
  }, [open, stop, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, place, onClose]);

  if (!open || !stop) return null;
  const last = k === stops.length - 1;

  return (
    <div
      ref={card}
      role="dialog"
      aria-label={`Tour, step ${k + 1} of ${stops.length}`}
      tabIndex={-1}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className="fixed z-50 flex w-[min(22rem,calc(100vw-24px))] flex-col gap-3 rounded-2xl bg-field p-5 shadow-[0_4px_8px_3px_rgba(60,64,67,0.15),0_1px_3px_rgba(60,64,67,0.3)] focus:outline-none"
    >
      <p className="text-sm text-muted">
        {k + 1} of {stops.length}
      </p>
      <p className="text-base">{stop.text}</p>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={btn.ghost + " px-2"} onClick={onClose}>
          Skip tour
        </button>
        <span className="flex gap-2">
          {k > 0 && (
            <button type="button" className={btn.secondary} onClick={() => setK(k - 1)}>
              Back
            </button>
          )}
          <button type="button" className={btn.primary} onClick={() => (last ? onClose() : setK(k + 1))}>
            {last ? "Done" : "Next"}
          </button>
        </span>
      </div>
    </div>
  );
}
