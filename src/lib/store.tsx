"use client";

// Prototype state. There is no backend yet: everything lives in the browser
// (React state, mirrored to localStorage so a page refresh keeps your place).
// There is no database; the AI calls go through src/lib/ai.tsx.
//
// Undo: `edit` records a snapshot so the change can be undone (toast button,
// the Undo/Redo buttons, or Ctrl+Z). `remove` is for permanent deletes: it
// clears the undo history, because a confirmed delete can't be brought back.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  initialGoals,
  initialManagerProfile,
  initialMemberProfile,
  initialMembers,
  initialTeamSetup,
  initialTrainings,
  type Goal,
  type ManagerProfile,
  type Member,
  type MemberProfile,
  type Slide,
  type TeamSetup,
  type Training,
} from "./data";
import type { CheckInAnalysis } from "./ai";

export type Survey = {
  wentWell: string;
  couldBeBetter: string;
  ratings: Record<string, number>; // goal id -> 1..5
  anythingElse: string;
};

export const emptySurvey: Survey = { wentWell: "", couldBeBetter: "", ratings: {}, anythingElse: "" };

export type State = {
  goals: Goal[];
  members: Member[];
  trainings: Training[];
  team: TeamSetup;
  managerProfile: ManagerProfile;
  memberProfile: MemberProfile;
  survey: Survey;
  submittedThisWeek: boolean;
  responsesThisWeek: number; // team count shown to the manager
  // AI summaries of this browser's own surveys. The raw answers are never
  // kept after submitting.
  mySurveys: { date: string; analysis: CheckInAnalysis }[];
};

const initialState: State = {
  goals: initialGoals,
  members: initialMembers,
  trainings: initialTrainings,
  team: initialTeamSetup,
  managerProfile: initialManagerProfile,
  memberProfile: initialMemberProfile,
  survey: emptySurvey,
  submittedThisWeek: false,
  responsesThisWeek: 6,
  mySurveys: [],
};

const KEY = "samepage-prototype-v2";
const MAX_HISTORY = 50;

type Toast = { id: number; message: string; undo: boolean };

type Store = State & {
  /** Change state without recording undo history (navigation flags, survey drafts). */
  update: (fn: (s: State) => State) => void;
  /** An undoable change. Calls with the same `key` close together share one undo step. */
  edit: (message: string, fn: (s: State) => State, key?: string) => void;
  /** A permanent delete: applies the change and clears undo history. */
  remove: (message: string, fn: (s: State) => State) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  updateTraining: (id: string, fn: (t: Training) => Training) => void;
  updateSlide: (trainingId: string, index: number, patch: Partial<Slide>) => void;
  reset: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(initialState);
  const [loaded, setLoaded] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const past = useRef<State[]>([]);
  const future = useRef<State[]>([]);
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        // Older saves don't have newer team settings (theme, AI rules).
        setState({ ...initialState, ...saved, team: { ...initialTeamSetup, ...saved.team } });
      }
    } catch {
      // storage unavailable: start fresh
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, loaded]);

  const show = useCallback((message: string, undo: boolean) => setToast({ id: Date.now(), message, undo }), []);

  const update = useCallback((fn: (s: State) => State) => setState(fn), []);

  const edit = useCallback(
    (message: string, fn: (s: State) => State, key?: string) => {
      const now = Date.now();
      const merge = key && lastKey.current?.key === key && now - lastKey.current.at < 2000;
      if (!merge) {
        past.current = [...past.current, stateRef.current].slice(-MAX_HISTORY);
        future.current = [];
        setHistoryTick((n) => n + 1);
        show(message, true);
      }
      lastKey.current = key ? { key, at: now } : null;
      setState(fn);
    },
    [show],
  );

  const remove = useCallback(
    (message: string, fn: (s: State) => State) => {
      past.current = [];
      future.current = [];
      lastKey.current = null;
      setHistoryTick((n) => n + 1);
      setState(fn);
      show(message, false);
    },
    [show],
  );

  const undo = useCallback(() => {
    const prev = past.current[past.current.length - 1];
    if (!prev) return show("Nothing to undo", false);
    past.current = past.current.slice(0, -1);
    future.current = [stateRef.current, ...future.current];
    lastKey.current = null;
    setHistoryTick((n) => n + 1);
    setState(prev);
    show("Change undone", false);
  }, [show]);

  const redo = useCallback(() => {
    const next = future.current[0];
    if (!next) return show("Nothing to redo", false);
    future.current = future.current.slice(1);
    past.current = [...past.current, stateRef.current];
    lastKey.current = null;
    setHistoryTick((n) => n + 1);
    setState(next);
    show("Change redone", false);
  }, [show]);

  // Ctrl+Z / Cmd+Z undo and Ctrl+Shift+Z / Ctrl+Y redo, except while typing,
  // where the browser's own text undo applies.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        redo();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const updateTraining = useCallback(
    (id: string, fn: (t: Training) => Training) =>
      setState((s) => ({ ...s, trainings: s.trainings.map((t) => (t.id === id ? fn(t) : t)) })),
    [],
  );
  const updateSlide = useCallback(
    (trainingId: string, index: number, patch: Partial<Slide>) =>
      updateTraining(trainingId, (t) => ({
        ...t,
        slides: t.slides.map((sl, i) => (i === index ? { ...sl, ...patch } : sl)),
      })),
    [updateTraining],
  );
  const reset = useCallback(() => {
    past.current = [];
    future.current = [];
    setHistoryTick((n) => n + 1);
    setState(initialState);
  }, []);

  void historyTick; // re-render when history changes so canUndo/canRedo stay current

  return (
    <Ctx.Provider
      value={{
        ...state,
        update,
        edit,
        remove,
        undo,
        redo,
        canUndo: past.current.length > 0,
        canRedo: future.current.length > 0,
        updateTraining,
        updateSlide,
        reset,
      }}
    >
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6">
        {toast && (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-lg bg-ink py-1.5 pl-5 pr-2 text-base text-white shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => {
                  setToast(null);
                  undo();
                }}
                className="min-h-11 rounded-full px-4 font-medium text-[#a8c7fa] hover:bg-white/10"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setToast(null)}
              className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:bg-white/10"
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}
