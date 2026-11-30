"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

// Drag-to-reorder for a list, by mouse, touch or keyboard.
// Pointer: press the handle and drag; the item moves to whichever slot is nearest.
// Keyboard: Tab to the handle, Space or Enter to pick up, arrow keys to move,
// Space or Enter to drop, Escape to put it back where it was.
// `move(from, to)` must use a functional state update, because several moves
// can happen before the next render.
export function useSortable(count: number, move: (from: number, to: number) => void) {
  const items = useRef(new Map<number, HTMLElement>());
  const dragging = useRef<number | null>(null);
  const moveRef = useRef(move);
  moveRef.current = move;
  const [grabbed, setGrabbed] = useState<{ index: number; from: number } | null>(null);
  const [activePointer, setActivePointer] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const handles = useRef(new Map<number, HTMLElement>());
  const keyMoving = useRef(false);

  // Moving a list item in the DOM drops keyboard focus, so put it back on the
  // handle that was moved.
  useEffect(() => {
    if (grabbed && keyMoving.current) {
      handles.current.get(grabbed.index)?.focus();
      keyMoving.current = false;
    }
  });

  const itemRef = (index: number) => (el: HTMLElement | null) => {
    if (el) items.current.set(index, el);
    else items.current.delete(index);
  };

  const nearest = (x: number, y: number) => {
    let best = -1;
    let bestD = Infinity;
    items.current.forEach((el, k) => {
      // Use where the item will rest, not where its slide animation has it now.
      const r = el.getBoundingClientRect();
      const t = new DOMMatrix(getComputedStyle(el).transform === "none" ? undefined : getComputedStyle(el).transform);
      const d = Math.hypot(x - (r.left - t.m41 + r.width / 2), y - (r.top - t.m42 + r.height / 2));
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    });
    return best;
  };

  const handleProps = (index: number, name: string) => ({
    ref: (el: HTMLElement | null) => {
      if (el) handles.current.set(index, el);
      else handles.current.delete(index);
    },
    "aria-label": `Reorder ${name}. Position ${index + 1} of ${count}.`,
    "aria-describedby": "sortable-help",
    "aria-pressed": grabbed?.index === index,
    title: "Drag to reorder",
    // Listen on the window while dragging: reordering moves list items in the
    // DOM, which would drop pointer capture on the handle.
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging.current = index;
      setActivePointer(index);
      const onMove = (ev: PointerEvent) => {
        const from = dragging.current;
        if (from === null) return;
        const to = nearest(ev.clientX, ev.clientY);
        if (to >= 0 && to !== from) {
          moveRef.current(from, to);
          dragging.current = to;
          setActivePointer(to);
        }
      };
      const onEnd = () => {
        dragging.current = null;
        setActivePointer(null);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onEnd);
        window.removeEventListener("pointercancel", onEnd);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onEnd);
      window.addEventListener("pointercancel", onEnd);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const k = e.key;
      if (k === " " || k === "Enter") {
        e.preventDefault();
        if (grabbed) {
          setGrabbed(null);
          setAnnounce(`${name} dropped at position ${index + 1} of ${count}.`);
        } else {
          setGrabbed({ index, from: index });
          setAnnounce(`${name} picked up. Use the arrow keys to move, Space to drop, Escape to cancel.`);
        }
        return;
      }
      if (!grabbed) return;
      if (k === "Escape") {
        e.preventDefault();
        if (grabbed.index !== grabbed.from) moveRef.current(grabbed.index, grabbed.from);
        setGrabbed(null);
        setAnnounce(`Move cancelled. ${name} is back at position ${grabbed.from + 1}.`);
        return;
      }
      const dir = k === "ArrowUp" || k === "ArrowLeft" ? -1 : k === "ArrowDown" || k === "ArrowRight" ? 1 : 0;
      if (!dir) return;
      e.preventDefault();
      const to = index + dir;
      if (to < 0 || to >= count) return;
      keyMoving.current = true;
      moveRef.current(index, to);
      setGrabbed({ index: to, from: grabbed.from });
      setAnnounce(`${name} moved to position ${to + 1} of ${count}.`);
    },
    onBlur: () => {
      if (grabbed && !keyMoving.current) setGrabbed(null);
    },
  });

  const isActive = (index: number) => grabbed?.index === index || activePointer === index;

  return { itemRef, handleProps, isActive, announce };
}

export function DragHandle(props: ReturnType<ReturnType<typeof useSortable>["handleProps"]> & { active?: boolean }) {
  const { active, ...rest } = props;
  return (
    <button
      type="button"
      {...rest}
      className={
        "inline-flex h-11 w-8 flex-none cursor-grab touch-none items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink active:cursor-grabbing " +
        (active ? "bg-brand-soft text-brand-ink" : "")
      }
    >
      <Icon name="grip" size={18} />
    </button>
  );
}

// One per page: the hint the handles point to, and the spoken updates.
export function SortableAnnouncer({ text }: { text: string }) {
  return (
    <>
      <span id="sortable-help" className="sr-only">
        Press Space to pick up, arrow keys to move, Space to drop.
      </span>
      <span aria-live="assertive" className="sr-only">
        {text}
      </span>
    </>
  );
}

// Move one item in an array.
export function moved<T>(list: T[], from: number, to: number) {
  const n = [...list];
  const [x] = n.splice(from, 1);
  n.splice(to, 0, x);
  return n;
}
