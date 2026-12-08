import { Icon } from "./Icon";

export type ExplainerStep = { label: string; title: string; body: string; lock?: boolean };

// Numbered step cards shared by the member-side "Where your answers go" and the
// manager-side "How the team summary works" explainers, so both read alike.
export function ExplainerSteps({ steps }: { steps: ExplainerStep[] }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex flex-col gap-1 rounded-2xl bg-canvas p-4 shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">
          <span className="text-sm font-medium text-brand">
            {i + 1}. {s.label}
          </span>
          <span className="flex items-center gap-1.5 text-base font-medium">
            {s.lock && <Icon name="lock" size={16} />}
            {s.title}
          </span>
          <span className="text-base text-muted">{s.body}</span>
        </li>
      ))}
    </ol>
  );
}

// Where survey answers go. Shown in full at the top of the survey, in the
// review step, and behind the thank-you page's "How your answers reach…"
// link, so the wording is the same everywhere.
export function HowAnswersAreUsed({ manager }: { manager: string }) {
  return (
    <ExplainerSteps
      steps={[
        {
          label: "You",
          title: "Your words stay with you",
          body: "AI turns your answers into a short summary. Your original answers aren't saved.",
          lock: true,
        },
        {
          label: "Your team",
          title: "Combined with teammates",
          body: "Your summary joins everyone else's once 3 or more people respond.",
        },
        {
          label: manager,
          title: `${manager} sees the team view`,
          body: "On their Overview page, as one team summary and goal averages. Never who said what.",
        },
      ]}
    />
  );
}
