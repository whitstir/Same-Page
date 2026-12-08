"use client";

import { useState } from "react";
import { btn, Modal } from "./ui";
import { Icon } from "./Icon";
import { ExplainerSteps, type ExplainerStep } from "./HowAnswersAreUsed";

// The manager-side counterpart of HowAnswersAreUsed. In testing, managers
// looked for each member's answers before working out that they're anonymous,
// so this says up front how the team view is built and what it can't show.
// "summary" sits by the Overview's team summary; "ratings" on Team Goals.
type Topic = "summary" | "ratings";

const content: Record<Topic, { link: string; title: string; steps: ExplainerStep[]; limits: string[] }> = {
  summary: {
    link: "How this summary works",
    title: "How the team summary works",
    steps: [
      {
        label: "Each member",
        title: "Answers become a short summary",
        body: "When someone submits the survey, AI sums up their answers. Their original words are deleted, not saved.",
        lock: true,
      },
      {
        label: "The team",
        title: "Summaries are combined",
        body: "Once 3 or more people respond, AI merges their summaries into one, leaving out names and details that could point to someone.",
      },
      {
        label: "You",
        title: "You see the team view",
        body: "The top need, wins, friction and issues raised, plus goal and value averages on Team Goals.",
      },
    ],
    limits: [
      "Anyone's own answers or summary. Their words aren't kept, and on a small team even a summary could show who wrote it.",
      "Who said what, or who responded. You see how many people responded, never which ones.",
      "This week's summary until at least 3 people respond. Until then it stays locked.",
      "Every detail. AI generalizes rare specifics and can miss nuance, so use the summary as a starting point and ask the team in your discussion.",
    ],
  },
  ratings: {
    link: "How ratings are collected",
    title: "How team ratings are collected",
    steps: [
      {
        label: "Each member",
        title: "Rates each goal and value",
        body: "In their first survey of the week, each member rates how the team is doing on each one, from 1 to 5.",
        lock: true,
      },
      {
        label: "The team",
        title: "Ratings are averaged",
        body: "Once 3 or more people have rated, their ratings become one team average for that week.",
      },
      {
        label: "You",
        title: "You see the trend",
        body: "Each goal and value shows the team average week by week, with trainings marked on the chart.",
      },
    ],
    limits: [
      "Anyone's own rating. Only the team average is shown, so no one's score can be picked out.",
      "Who rated, or why. Reasons people give in their written answers go into the AI team summary on Overview, without names.",
      "Weeks where fewer than 3 people rated. Those weeks are left off the chart to protect anonymity.",
    ],
  },
};

export function HowSummariesWork({ topic }: { topic: Topic }) {
  const c = content[topic];
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-11 items-center gap-1.5 text-base font-medium text-brand underline underline-offset-[3px]"
      >
        <Icon name="lock" size={16} />
        {c.link}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={c.title} wide>
        <ExplainerSteps steps={c.steps} />
        <section aria-labelledby={`h-limits-${topic}`} className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
          <h3 id={`h-limits-${topic}`} className="flex items-center gap-1.5 text-base font-medium">
            <Icon name="eyeOff" size={18} />
            What you won&apos;t see, and why
          </h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-base text-muted">
            {c.limits.map((l) => {
              const [head, ...rest] = l.split(". ");
              return (
                <li key={l}>
                  <span className="font-medium text-ink">{head}.</span> {rest.join(". ")}
                </li>
              );
            })}
          </ul>
        </section>
        <button type="button" className={`${btn.primary} self-end`} onClick={() => setOpen(false)}>
          Got it
        </button>
      </Modal>
    </>
  );
}
