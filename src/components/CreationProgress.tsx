import { Icon } from "./Icon";

// The four stages of making a new training, shown across the top of the page
// from the first wizard step until the discussion is scheduled.
export const creationStages = [
  { label: "Design", hint: "Topic, length and outline" },
  { label: "Generate with AI", hint: "AI writes the slides" },
  { label: "Revise", hint: "Edit or ask AI for changes" },
  { label: "Schedule", hint: "Pick a discussion date" },
] as const;

export function CreationProgress({ at }: { at: 0 | 1 | 2 | 3 }) {
  return (
    <div data-tour="progress" className="border-b border-line bg-surface">
      <ol aria-label="New training progress" className="mx-auto grid max-w-6xl grid-cols-4 gap-2 px-4 py-3 sm:gap-3 sm:px-6">
        {creationStages.map((s, k) => {
          const state = k < at ? "done" : k === at ? "current" : "todo";
          return (
            <li key={s.label} aria-current={state === "current" ? "step" : undefined} className="flex min-w-0 flex-col gap-2">
              <span aria-hidden="true" className={"h-1.5 rounded-full " + (state === "todo" ? "bg-brand-soft" : "bg-accent")} />
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className={
                    "hidden h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold sm:flex " +
                    (state === "done"
                      ? "bg-brand text-white"
                      : state === "current"
                        ? "border-2 border-brand text-brand-ink"
                        : "border border-line-strong text-muted")
                  }
                >
                  {state === "done" ? <Icon name="check" size={14} /> : k + 1}
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className={"text-sm " + (state === "todo" ? "text-muted" : "font-medium text-ink")}>
                    {s.label}
                    {state === "done" && <span className="sr-only"> (done)</span>}
                  </span>
                  <span className="hidden text-xs text-muted md:block">{s.hint}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
