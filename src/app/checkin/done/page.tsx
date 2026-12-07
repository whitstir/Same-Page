"use client";

import Link from "next/link";
import { useState } from "react";
import { useStore } from "@/lib/store";
import { btn, Modal } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { HowAnswersAreUsed } from "@/components/HowAnswersAreUsed";

export default function DonePage() {
  const { managerProfile: m, team } = useStore();
  const first = m.name.split(" ")[0];
  const [explaining, setExplaining] = useState(false);

  // Only the contact methods the manager ticked "Show on survey" for.
  const showEmail = m.show.email && !!m.email;
  const contacts = [
    m.show.phone && m.phone && { href: `tel:${m.phone.replace(/[^\d+]/g, "")}`, label: `Call or text ${first}`, detail: m.phone, icon: "phone" as const },
    m.show.slack && m.slack && { href: m.slack, label: `Message ${first} on Slack`, detail: "Opens Slack", icon: "send" as const },
  ].filter(Boolean) as { href: string; label: string; detail: string; icon: "send" | "phone" }[];

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <span aria-hidden="true" className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Icon name="check" size={32} />
        </span>
        <h1 className="text-h1 font-medium leading-tight tracking-tight">Thank you for completing the survey</h1>
        <p className="max-w-prose text-base text-muted">
          Your summary is in. {first} will see it combined with your teammates&apos; after the survey closes on{" "}
          {team.surveyCloses.replace(",", " at")}, never on its own.
        </p>
        <button type="button" onClick={() => setExplaining(true)} className="flex min-h-11 items-center gap-1.5 text-base font-medium text-brand underline underline-offset-[3px]">
          <Icon name="lock" size={16} />
          How your answers reach {first}
        </button>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Link href="/home/" className={btn.primary}>
            Back to home
          </Link>
          <Link href="/profile/" className={btn.secondary}>
            Update profile
          </Link>
          <button type="button" className={btn.secondary} onClick={() => window.close()}>
            Close this window
          </button>
        </div>
      </div>

      {(showEmail || contacts.length > 0) && (
        <section aria-labelledby="talk-heading" className="flex flex-col gap-3 rounded-2xl bg-canvas p-5 shadow-[0_1px_3px_rgba(60,64,67,0.25),0_1px_8px_rgba(60,64,67,0.12)]">
          <div>
            <h2 id="talk-heading" className="text-h3 font-medium">
              Need to talk with {first}?
            </h2>
            <p className="flex items-center gap-1.5 text-base text-muted">
              <Icon name="eye" size={16} />
              This isn&apos;t anonymous. {first} will know it&apos;s you.
            </p>
          </div>
          {showEmail && <EmailOptions email={m.email} />}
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

      <Modal open={explaining} onClose={() => setExplaining(false)} title={`How your answers reach ${first}`} wide>
        <HowAnswersAreUsed manager={first} />
        <button type="button" className={`${btn.primary} self-end`} onClick={() => setExplaining(false)}>
          Got it
        </button>
      </Modal>
    </div>
  );
}

// Web-mail links and a copy button instead of a mailto: link, which makes the
// computer ask which mail app to open.
function EmailOptions({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const to = encodeURIComponent(email);
  const copy = async () => {
    await navigator.clipboard.writeText(email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-col gap-2 sm:flex-row">
        <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${to}`} target="_blank" rel="noreferrer" className={btn.secondary + " flex-1"}>
          <Icon name="mail" size={18} />
          Open in Gmail
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <a href={`https://outlook.office.com/mail/deeplink/compose?to=${to}`} target="_blank" rel="noreferrer" className={btn.secondary + " flex-1"}>
          <Icon name="mail" size={18} />
          Open in Outlook
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <button type="button" className={btn.secondary + " flex-1"} onClick={copy} aria-live="polite">
          {copied ? <Icon name="check" size={18} /> : null}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <span className="text-center text-sm text-muted">
        {email}
      </span>
    </div>
  );
}
