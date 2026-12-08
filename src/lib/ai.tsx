"use client";

// Calls the SamePage AI function (a Supabase Edge Function that holds the
// Claude API key). Every request carries the app passcode; the first time an
// AI step runs, a dialog asks for it and the browser remembers it.

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { btn, inputCls, Modal } from "@/components/ui";
import type { Slide } from "./data";
import type { DeckSlide } from "./deck";
import type { LayoutId, MotifId, PaletteKey, ThemeId } from "./themes";
import type { SlideOp } from "./pptxDoc";

export const AI_URL =
  process.env.NEXT_PUBLIC_AI_URL ?? "https://rpiwqnrqywqoiluimtwk.supabase.co/functions/v1/ai";

const PASSCODE_KEY = "samepage-ai-passcode";

// ---------- job types (match supabase/functions/ai/index.ts) ----------

export type CheckInAnalysis = {
  memberSummary: string;
  themes: string[];
  sentiment: "positive" | "mixed" | "negative" | "neutral";
  wins: string[];
  friction: string[];
  issues: string[];
  trainingNeeds: string[];
};

/** The design job's answer. Empty strings mean "keep the theme's own". */
export type DesignChoice = {
  mentioned: boolean; // the instructions asked for a look
  tier: "theme" | "colors" | "custom";
  theme: ThemeId;
  name: string;
  colors: Partial<Record<PaletteKey, string>>;
  headFont: string;
  bodyFont: string;
  motif: MotifId | "none" | ""; // decorative graphics; "none" removes them, "" keeps what's there
  motifColor: string; // hex for the graphics only, "" for the accent (or what they have now)
  reason: string;
};

/** A checked YouTube video the manager can pick. `seconds` is null when the length isn't known. */
export type VideoOption = { url: string; title: string; channel: string; seconds: number | null; thumbnail: string };

/** A slide as the AI plans it: empty strings and lists mean "not used". */
export type AiDeckSlide = {
  layout: LayoutId;
  kind: Slide["kind"];
  title: string;
  kicker: string;
  subtitle: string;
  bullets: string[];
  prompt: string;
  left: { heading: string; bullets: string[] };
  right: { heading: string; bullets: string[] };
  notes: string;
  minutes: number;
  videoQuery: string;
  video?: { title: string; url: string };
};

type Jobs = {
  analyze: {
    input: {
      answers: { wentWell: string; couldBeBetter: string; issues: string; improvementNote: string; anythingElse: string };
      improvement: number;
      goals: string[];
      names: string[];
    };
    output: CheckInAnalysis;
  };
  topics: {
    input: { summary: unknown; goals: unknown; request: string; rules: string[] };
    output: { topics: { title: string; why: string }[] };
  };
  subtopics: {
    input: { topic: string; minutes: number; contents: string[]; summary: unknown; request: string; rules: string[] };
    output: { subtopics: { title: string; minutes: number }[] };
  };
  deck: {
    input: {
      topic: string;
      minutes: number;
      contents: string[];
      subtopics: { title: string; minutes: number }[];
      summary: unknown; // null when the manager turned off "Consider survey results"
      instructions: string;
      rules: string[];
      videos?: number; // set by the manager on Review; wins over the instructions
    };
    output: { slides: AiDeckSlide[]; videoNote: string };
  };
  // Change one slide's design: gets a short shape list, returns only the changes.
  slide: {
    input: {
      slide: unknown;
      width: number;
      height: number;
      topic: string;
      outline: string[];
      index: number;
      request: string;
      theme: { name: string; headFont: string; bodyFont: string; colors: Record<string, string> } | null;
      rules: string[];
      history?: string[]; // earlier requests this session and what happened to them
    };
    output: { summary: string; ops: SlideOp[] };
  };
  // Change only the words on one slide (fast path).
  words: {
    input: { boxes: { id: string; label: string; text: string }[]; notes: string; topic: string; outline: string[]; index: number; request: string; rules: string[]; history?: string[] };
    output: { summary: string; boxes: { id: string; text: string }[]; notes: string | null };
  };
  // Pick the deck's design (theme, colors, fonts) from the manager's instructions.
  design: {
    input: {
      instructions: string;
      topic: string;
      allowCustom: boolean;
      teamTheme: string;
      themes: { id: string; name: string; about: string; colors: Record<string, string>; headFont: string; bodyFont: string }[];
      fonts: string[];
      // The deck's design now, when an existing deck's look is being changed.
      current?: { theme: string; name: string; colors: Record<string, string>; headFont: string; bodyFont: string; motif: string; motifColor: string };
      previous?: { result: unknown; problems: string[] };
      // Earlier design requests in this session and what came of them, oldest first.
      history?: string[];
      motifs: string[];
    };
    output: DesignChoice;
  };
  // Is a message an instruction about the slides?
  check: {
    input: { topic: string; request: string; limits: { id: string; what: string }[] };
    output: { related: boolean; wordingOnly: boolean; video: boolean; deckStyle: boolean; limit: string };
  };
  // "Add a video": which slide(s), and up to 3 checked YouTube videos for each.
  video: {
    input: {
      request: string;
      topic: string;
      scope: "slide" | "all";
      slides: { index: number; title: string; text: string; minutes: number; hasVideo: boolean; hasSlot: boolean }[];
      rules: string[];
    };
    output: { message: string; placements: { index: number; query: string; options: VideoOption[] }[] };
  };
};

export type Job = keyof Jobs;

/** Turns the AI's empty strings and lists back into a deck plan. */
export function toDeckSlide(s: AiDeckSlide): DeckSlide {
  const col = (c: { heading: string; bullets: string[] }) => (c.heading || c.bullets.length ? c : undefined);
  return {
    layout: s.layout,
    kind: s.kind,
    title: s.title,
    kicker: s.kicker || undefined,
    subtitle: s.subtitle || undefined,
    bullets: s.bullets.length ? s.bullets : undefined,
    prompt: s.prompt.trim() || undefined,
    left: col(s.left),
    right: col(s.right),
    video: s.video,
    videoQuery: s.layout === "video" && !s.video ? s.videoQuery || undefined : undefined,
    notes: s.notes,
    minutes: Math.max(1, Math.round(s.minutes || 1)),
  };
}

/** The team's AI rules that are turned on, as plain sentences. */
export const activeRules = (rules: { text: string; on: boolean }[]) => rules.filter((r) => r.on && r.text.trim()).map((r) => r.text.trim());

export class AiCancelled extends Error {
  constructor() {
    super("The AI needs the app passcode.");
  }
}

// ---------- passcode storage ----------

function readPasscode(): string {
  try {
    return window.localStorage.getItem(PASSCODE_KEY) ?? "";
  } catch {
    return "";
  }
}
function writePasscode(v: string) {
  try {
    if (v) window.localStorage.setItem(PASSCODE_KEY, v);
    else window.localStorage.removeItem(PASSCODE_KEY);
  } catch {
    // storage unavailable: the passcode lasts for this page only
  }
}

// ---------- provider ----------

type Ai = {
  run: <J extends Job>(job: J, input: Jobs[J]["input"]) => Promise<Jobs[J]["output"]>;
  hasPasscode: () => boolean;
  askPasscode: () => Promise<string>;
  forgetPasscode: () => void;
};

const Ctx = createContext<Ai | null>(null);

export function AiProvider({ children }: { children: React.ReactNode }) {
  const memory = useRef<string>("");
  const pending = useRef<{ resolve: (v: string) => void; reject: (e: Error) => void } | null>(null);
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [value, setValue] = useState("");

  const current = () => memory.current || readPasscode();

  const askPasscode = useCallback((wasWrong = false) => {
    pending.current?.reject(new AiCancelled());
    setWrong(wasWrong);
    setValue("");
    shouldBeOpen.current = true;
    setOpen(true);
    return new Promise<string>((resolve, reject) => {
      pending.current = { resolve, reject };
    });
  }, []);

  // The dialog's "close" event can arrive late, after the dialog has been
  // reopened for a wrong passcode. Only treat it as the user cancelling
  // (Escape) when the prompt should be open but the dialog is really closed.
  const shouldBeOpen = useRef(false);
  const onDialogClose = (e?: React.SyntheticEvent<HTMLDialogElement>) => {
    if (shouldBeOpen.current && e && !e.currentTarget.open) finish(null);
  };

  const finish = (code: string | null) => {
    const p = pending.current;
    pending.current = null;
    shouldBeOpen.current = false;
    setOpen(false);
    if (code) {
      memory.current = code;
      writePasscode(code);
      p?.resolve(code);
    } else {
      p?.reject(new AiCancelled());
    }
  };

  const forgetPasscode = useCallback(() => {
    memory.current = "";
    writePasscode("");
  }, []);

  const run = useCallback(
    async <J extends Job>(job: J, input: Jobs[J]["input"]): Promise<Jobs[J]["output"]> => {
      let passcode = current() || (await askPasscode());
      for (let attempt = 0; attempt < 3; attempt++) {
        let res: Response;
        try {
          res = await fetch(AI_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-passcode": passcode },
            body: JSON.stringify({ job, input }),
          });
        } catch {
          throw new Error("Couldn't reach the AI. Check your connection and try again.");
        }
        if (res.status === 401) {
          forgetPasscode();
          passcode = await askPasscode(true);
          continue;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || `The AI request failed (${res.status}).`);
        return data as Jobs[J]["output"];
      }
      throw new AiCancelled();
    },
    [askPasscode, forgetPasscode],
  );

  const ai: Ai = useMemo(
    () => ({
      run,
      hasPasscode: () => !!(memory.current || readPasscode()),
      askPasscode: () => askPasscode(false),
      forgetPasscode,
    }),
    [run, askPasscode, forgetPasscode],
  );

  return (
    <Ctx.Provider value={ai}>
      {children}
      <Modal open={open} onClose={onDialogClose} title="Enter the app passcode">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) finish(value.trim());
          }}
        >
          <p className="text-sm leading-relaxed text-muted">
            The AI steps in this prototype need a passcode so strangers can&apos;t use up our AI credits. Ask your team
            for it. This browser will remember it.
          </p>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Passcode
            <input
              type="password"
              autoFocus
              autoComplete="off"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={wrong}
              aria-describedby={wrong ? "passcode-error" : undefined}
              className={inputCls + " font-normal"}
            />
          </label>
          {wrong && (
            <p id="passcode-error" role="alert" className="text-sm font-semibold text-[#b42318]">
              That passcode didn&apos;t work. Try again.
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" className={`${btn.secondary} flex-1`} onClick={() => finish(null)}>
              Cancel
            </button>
            <button type="submit" className={`${btn.primary} flex-1`} disabled={!value.trim()}>
              Continue
            </button>
          </div>
        </form>
      </Modal>
    </Ctx.Provider>
  );
}

export function useAI() {
  const ai = useContext(Ctx);
  if (!ai) throw new Error("useAI must be used inside AiProvider");
  return ai;
}

/** A readable message for an error from `run`. */
export function aiErrorMessage(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong. Try again.";
}
