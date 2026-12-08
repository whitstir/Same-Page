"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { btn, Modal } from "./ui";

// A form draft that saves itself shortly after you stop typing.
// `save` receives the latest draft; `saving` is true until it has run.
export function useAutosave<T>(initial: T, save: (draft: T) => void, delay = 900) {
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(draft);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    saveRef.current(latest.current);
    setSaving(false);
  }, []);

  const change = useCallback(
    (fn: (d: T) => T) => {
      setDraft((d) => {
        const next = fn(d);
        latest.current = next;
        return next;
      });
      setSaving(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [delay, flush],
  );

  // Keep the draft in step with outside changes (undo, reset) while idle.
  // Pass a function to keep parts of the current draft (e.g. text that isn't
  // valid yet, so it was never saved).
  const reset = useCallback((value: T | ((current: T) => T)) => {
    if (timer.current) return;
    const next = typeof value === "function" ? (value as (current: T) => T)(latest.current) : value;
    latest.current = next;
    setDraft(next);
  }, []);

  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
      saveRef.current(latest.current);
    }
  }, []);

  return { draft, change, saving, flush, reset };
}

// Asks before leaving the page while a change is still saving: on reload or
// tab close (browser prompt), and on in-app links (our own dialog).
export function LeaveGuard({ when, onSaveNow }: { when: boolean; onSaveNow: () => void }) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!when) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || !a.href) return;
      const url = new URL(a.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setTarget(url.pathname + url.search);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [when]);

  const go = (save: boolean) => {
    const t = target;
    setTarget(null);
    if (save) onSaveNow();
    if (t) router.push(t.replace(process.env.NEXT_PUBLIC_BASE_PATH ?? "", "") || "/");
  };

  return (
    <Modal open={!!target} onClose={() => setTarget(null)} title="Your last change is still saving">
      <p className="text-base text-muted">Leave now and it may not be saved. You can save it first, or stay on this page.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.ghost} onClick={() => go(false)}>
          Leave without saving
        </button>
        <button type="button" className={btn.secondary} onClick={() => setTarget(null)} autoFocus>
          Stay on page
        </button>
        <button type="button" className={btn.primary} onClick={() => go(true)}>
          Save and leave
        </button>
      </div>
    </Modal>
  );
}
