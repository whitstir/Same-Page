import type { Training } from "@/lib/data";
import { formatDate } from "@/lib/data";
import { Icon } from "./Icon";

// Where a training is in its life: Draft → Scheduled → Discussed → Shared.
const labels = ["Draft", "Scheduled", "Discussed", "Shared"] as const;

export function trainingStep(t: Training) {
  if (t.status === "draft") return 0;
  if (t.status === "published") return 1;
  return t.sharedWithTeam ? 3 : 2;
}

export function TrainingSteps({ t, compact }: { t: Training; compact?: boolean }) {
  const at = trainingStep(t);
  const detail = at === 1 && t.discussionDate ? ` · ${formatDate(t.discussionDate)}` : "";

  if (compact) {
    return (
      <span className="flex items-center gap-2 text-sm text-muted">
        <span aria-hidden="true" className="flex gap-1">
          {labels.map((l, k) => (
            <span key={l} className={"h-1.5 w-5 rounded-full " + (k <= at ? "bg-accent" : "bg-brand-soft")} />
          ))}
        </span>
        <span>
          <span className="sr-only">Step {at + 1} of 4: </span>
          <span className="font-medium text-ink">{labels[at]}</span>
          {detail}
        </span>
      </span>
    );
  }

  return (
    <ol aria-label="Training progress" className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {labels.map((l, k) => {
        const state = k < at ? "done" : k === at ? "current" : "todo";
        return (
          <li key={l} aria-current={state === "current" ? "step" : undefined} className="flex items-center gap-2">
            {k > 0 && <span aria-hidden="true" className={"h-0.5 w-6 " + (k <= at ? "bg-accent" : "bg-line-strong/40")} />}
            <span
              className={
                "flex h-6 w-6 flex-none items-center justify-center rounded-full text-xs font-semibold " +
                (state === "done"
                  ? "bg-brand text-white"
                  : state === "current"
                    ? "border-2 border-brand text-brand-ink"
                    : "border border-line-strong text-muted")
              }
            >
              {state === "done" ? <Icon name="check" size={14} /> : k + 1}
            </span>
            <span className={"text-sm " + (state === "todo" ? "text-muted" : "font-medium text-ink")}>
              {l}
              {k === 1 && t.discussionDate && at >= 1 ? ` · ${formatDate(t.discussionDate)}` : ""}
              {state === "done" && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
