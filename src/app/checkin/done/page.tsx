"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { btn } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { HowAnswersAreUsed } from "@/components/HowAnswersAreUsed";

export default function DonePage() {
  const { managerProfile: m, team } = useStore();
  const first = m.name.split(" ")[0];

  // Only the contact methods the manager ticked "Show on survey" for.
  const contacts = [
    m.show.email && m.email && { href: `mailto:${m.email}`, label: `Email ${first}`, detail: m.email, icon: "mail" as const },
    m.show.phone && m.phone && { href: `tel:${m.phone.replace(/[^\d+]/g, "")}`, label: `Call or text ${first}`, detail: m.phone, icon: "phone" as const },
    m.show.slack && m.slack && { href: m.slack, label: `Message ${first} on Slack`, detail: "Opens Slack", icon: "send" as const },
  ].filter(Boolean) as { href: string; label: string; detail: string; icon: "mail" | "send" | "phone" }[];

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Icon name="check" size={32} />
        </span>
        <h1 className="text-[2rem] font-medium leading-tight tracking-tight">Thank you for completing the survey</h1>
        <p className="max-w-prose text-base text-muted">
          Your summary is in. {first} will see it combined with your teammates&apos; after the survey closes on{" "}
          {team.surveyCloses.replace(",", " at")}, never on its own.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Link href="/trainings/" className={btn.primary}>
            View past trainings
          </Link>
          <Link href="/profile/" className={btn.secondary}>
            Update profile
          </Link>
          <button type="button" className={btn.secondary} onClick={() => window.close()}>
            Close this window
          </button>
        </div>
      </div>

      <section aria-labelledby="where-heading" className="flex flex-col gap-3">
        <h2 id="where-heading" className="text-xl font-medium">
          Where your answers go
        </h2>
        <HowAnswersAreUsed manager={first} />
      </section>

      {contacts.length > 0 && (
        <section aria-labelledby="talk-heading" className="flex flex-col gap-3 rounded-2xl bg-canvas p-5 shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">
          <div>
            <h2 id="talk-heading" className="text-xl font-medium">
              Need to talk with {first}?
            </h2>
            <p className="flex items-center gap-1.5 text-base text-muted">
              <Icon name="eye" size={16} />
              This isn&apos;t anonymous. {first} will know it&apos;s you.
            </p>
          </div>
          <ul className="flex flex-col gap-2 sm:flex-row">
            {contacts.map((c) => (
              <li key={c.href} className="flex-1">
                <a
                  href={c.href}
                  target={c.href.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className={btn.secondary + " w-full"}
                >
                  <Icon name={c.icon} size={18} />
                  {c.label}
                  {c.href.startsWith("http") && <span className="sr-only"> (opens in a new tab)</span>}
                </a>
                <span className="mt-1 block text-center text-sm text-muted">{c.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
