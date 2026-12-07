import { Icon } from "./Icon";

// Where survey answers go. Shown in full at the top of the survey, in the
// review step, and behind the thank-you page's "How your answers reach…"
// link, so the wording is the same everywhere.
export function HowAnswersAreUsed({ manager }: { manager: string }) {
  const steps = [
    {
      label: "You",
      title: "Your words stay with you",
      body: "AI turns your answers into a short summary. Your original answers aren't saved.",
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
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="flex flex-col gap-1 rounded-2xl bg-canvas p-4 shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">
          <span className="text-sm font-medium text-brand">
            {i + 1}. {s.label}
          </span>
          <span className="flex items-center gap-1.5 text-base font-medium">
            {i === 0 && <Icon name="lock" size={16} />}
            {s.title}
          </span>
          <span className="text-base text-muted">{s.body}</span>
        </li>
      ))}
    </ol>
  );
}
