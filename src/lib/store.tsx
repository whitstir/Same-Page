"use client";

// Prototype state. There is no backend yet: everything lives in the browser
// (React state, mirrored to localStorage so a page refresh keeps your place).
// There is no database; the AI calls go through src/lib/ai.tsx.
//
// Undo: `edit` records what a change did so it can be undone (toast button,
// the Undo/Redo buttons, or Ctrl+Z). Each page has its own undo history: undo
// only steps back through edits made on the current page, and restores only
// the parts of the app that edit touched. `remove` is for permanent deletes:
// it clears the undo history, because a confirmed delete can't be brought back.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  type DataSet,
  type Goal,
  type ManagerProfile,
  type Member,
  type MemberProfile,
  type Slide,
  type TeamSetup,
  type TeamSummary,
  type Training,
  type TrainingSetup,
} from "./data";
import type { CheckInAnalysis } from "./ai";
import { dataSets, defaultDataSet, getDataSet } from "./dataSets";

export type Survey = {
  wentWell: string;
  couldBeBetter: string;
  ratings: Record<string, number>; // goal id -> 1..5
  anythingElse: string;
};

export const emptySurvey: Survey = { wentWell: "", couldBeBetter: "", ratings: {}, anythingElse: "" };

export type State = {
  dataSet: string; // which demo team is showing (src/lib/dataSets.ts)
  goals: Goal[];
  members: Member[];
  trainings: Training[];
  // New trainings saved as drafts before their slides were generated.
  setups: TrainingSetup[];
  team: TeamSetup;
  managerProfile: ManagerProfile;
  memberProfile: MemberProfile;
  survey: Survey;
  submittedThisWeek: boolean;
  responsesThisWeek: number; // team count shown to the manager
  // This week's team summary, made when the last needed response comes in
  // (the demo user's survey); null until then.
  weekSummary: TeamSummary | null;
  // AI summaries of this browser's own surveys. The raw answers are never
  // kept after submitting.
  mySurveys: { date: string; analysis: CheckInAnalysis }[];
};

const stateFor = (d: DataSet): State => ({
  dataSet: d.id,
  goals: d.goals,
  members: d.members,
  trainings: d.trainings,
  setups: [],
  team: d.team,
  managerProfile: d.managerProfile,
  memberProfile: d.memberProfile,
  survey: emptySurvey,
  submittedThisWeek: false,
  responsesThisWeek: 2, // the two teammates; the demo user's survey is the third
  weekSummary: null,
  mySurveys: [],
});

const initialState = stateFor(getDataSet(defaultDataSet));

const KEY = "samepage-prototype-v4"; // v4: 3-person team, summary built from the survey
const MAX_HISTORY = 50;

type Toast = { id: number; message: string; undo: boolean };

type Store = State & {
  /** The demo data set that's showing (past summaries, teammates' answers, ...). */
  data: DataSet;
  /** Start fresh with another demo data set. */
  switchDataSet: (id: string) => void;
  /** Change state without recording undo history (navigation flags, survey drafts). */
  update: (fn: (s: State) => State) => void;
  /** An undoable change. Calls with the same `key` close together share one undo step.
   * Undoing says "<thing> undone", the thing being the message without its
   * last word ("AI rules saved" → "AI rules undone"). `undone` replaces that
   * when it would read wrong (e.g. "Invite canceled …" for "Invite sent"). */
  edit: (message: string, fn: (s: State) => State, key?: string, undone?: string) => void;
  /** A permanent delete: applies the change and clears undo history. */
  remove: (message: string, fn: (s: State) => State) => void;
  /** Undo / redo the last edit made on the current page. */
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** What undo / redo would do on this page, e.g. "Goal added". */
  undoLabel: string;
  redoLabel: string;
  updateTraining: (id: string, fn: (t: Training) => Training) => void;
  updateSlide: (trainingId: string, index: number, patch: Partial<Slide>) => void;
  reset: () => void;
  /** True once the saved state has been read from localStorage. */
  loaded: boolean;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(initialState);
  const [loaded, setLoaded] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  // History entries: the page they were made on, what they did, and the state
  // before and after. `future` is newest-first.
  type Entry = { scope: string; message: string; undone?: string; before: State; after: State };
  const past = useRef<Entry[]>([]);
  const future = useRef<Entry[]>([]);
  const pathname = usePathname() || "/";
  const scope = pathname.endsWith("/") ? pathname : pathname + "/";
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const lastKey = useRef<{ key: string; at: number } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    try {
      // A link can pick the data set: ?demo=google or ?demo=helpdesk.
      const asked = new URLSearchParams(window.location.search).get("demo");
      const pick = asked && dataSets.some((d) => d.id === asked) ? asked : null;
      const raw = window.localStorage.getItem(KEY);
      const saved = raw ? JSON.parse(raw) : null;
      // Saves from before data sets existed are the help desk.
      const savedSet = saved ? saved.dataSet ?? "helpdesk" : null;
      if (saved && (!pick || pick === savedSet)) {
        const base = stateFor(getDataSet(savedSet));
        // Older saves don't have newer team settings (theme, AI rules).
        setState({ ...base, ...saved, dataSet: savedSet, team: { ...base.team, ...saved.team } });
      } else if (pick) {
        setState(stateFor(getDataSet(pick)));
        if (saved) import("./deckStore").then((m) => m.clearDecks()).catch(() => {});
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
    (message: string, fn: (s: State) => State, key?: string, undone?: string) => {
      const now = Date.now();
      const here = scopeRef.current;
      const before = stateRef.current;
      const after = fn(before);
      const last = past.current[past.current.length - 1];
      const merge = key && lastKey.current?.key === key && now - lastKey.current.at < 2000 && last?.scope === here;
      if (merge) {
        last.after = after;
      } else {
        past.current = [...past.current, { scope: here, message, undone, before, after }].slice(-MAX_HISTORY);
        future.current = future.current.filter((e) => e.scope !== here);
        setHistoryTick((n) => n + 1);
        show(message, true);
      }
      lastKey.current = key ? { key, at: now } : null;
      stateRef.current = after;
      setState(after);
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

  // Put back only the parts of the state an edit changed (goals, team, ...).
  const restore = (from: State, to: State) => {
    const cur = stateRef.current;
    const next = { ...cur } as Record<string, unknown>;
    for (const k of Object.keys(to) as (keyof State)[]) if (from[k] !== to[k]) next[k] = to[k];
    stateRef.current = next as State;
    setState(next as State);
  };

  const undo = useCallback(() => {
    const at = past.current.map((e) => e.scope).lastIndexOf(scopeRef.current);
    if (at < 0) return show("Nothing to undo on this page", false);
    const e = past.current[at];
    past.current = past.current.filter((_, k) => k !== at);
    future.current = [e, ...future.current];
    lastKey.current = null;
    setHistoryTick((n) => n + 1);
    restore(e.after, e.before);
    show(e.undone ?? `${e.message.replace(/ (saved|added|created|changed|updated|sent)$/, "")} undone`, false);
  }, [show]);

  const redo = useCallback(() => {
    const at = future.current.findIndex((e) => e.scope === scopeRef.current);
    if (at < 0) return show("Nothing to redo on this page", false);
    const e = future.current[at];
    future.current = future.current.filter((_, k) => k !== at);
    past.current = [...past.current, e];
    lastKey.current = null;
    setHistoryTick((n) => n + 1);
    restore(e.before, e.after);
    show(`Redone: ${e.message}`, false);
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
  const startFresh = useCallback((id: string) => {
    past.current = [];
    future.current = [];
    setHistoryTick((n) => n + 1);
    setState(stateFor(getDataSet(id)));
    // Edited or uploaded slide files go too, so the demo decks are built fresh.
    import("./deckStore").then((m) => m.clearDecks()).catch(() => {});
  }, []);
  const reset = useCallback(() => startFresh(stateRef.current.dataSet), [startFresh]);
  const switchDataSet = startFresh;

  void historyTick; // re-render when history changes so canUndo/canRedo stay current

  return (
    <Ctx.Provider
      value={{
        ...state,
        data: getDataSet(state.dataSet),
        switchDataSet,
        update,
        edit,
        remove,
        undo,
        redo,
        canUndo: past.current.some((e) => e.scope === scope),
        canRedo: future.current.some((e) => e.scope === scope),
        undoLabel: [...past.current].reverse().find((e) => e.scope === scope)?.message ?? "",
        redoLabel: future.current.find((e) => e.scope === scope)?.message ?? "",
        updateTraining,
        updateSlide,
        reset,
        loaded,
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
