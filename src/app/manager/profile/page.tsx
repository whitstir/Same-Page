"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { AiCancelled, useAI } from "@/lib/ai";
import { phoneProblem, type ManagerProfile } from "@/lib/data";
import { btn, ConfirmDelete, inputCls, PageBody, PageHeader, Panel, SaveStatus } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { LeaveGuard, useAutosave } from "@/components/autosave";

type Contact = Pick<ManagerProfile, "name" | "email" | "phone" | "slack" | "show">;
type Team = ManagerProfile["teams"][number];

export default function ManagerProfilePage() {
  const { managerProfile: p, edit } = useStore();
  const auto = useAutosave<Contact>(
    { name: p.name, email: p.email, phone: p.phone, slack: p.slack, show: p.show },
    // A phone number that isn't valid isn't saved; the last good one stays.
    (d) =>
      edit(
        "Profile saved",
        (s) => ({ ...s, managerProfile: { ...s.managerProfile, ...d, phone: phoneProblem(d.phone) ? s.managerProfile.phone : d.phone } }),
        "manager-profile",
        "Profile change undone",
      ),
  );
  const { reset } = auto;
  // An invalid phone number stays in the box (with its error) after the save.
  useEffect(
    () => reset((cur) => ({ name: p.name, email: p.email, phone: phoneProblem(cur.phone) ? cur.phone : p.phone, slack: p.slack, show: p.show })),
    [p, reset],
  );
  const set = (patch: Partial<Contact>) => auto.change((d) => ({ ...d, ...patch }));
  const d = auto.draft;
  const first = d.name.split(" ")[0] || "you";
  const phoneError = phoneProblem(d.phone);

  const methods = [
    { key: "email" as const, label: "Email", type: "email", autoComplete: "email", preview: `Email ${first}` },
    { key: "phone" as const, label: "Phone", type: "tel", autoComplete: "tel", preview: `Call or text ${first}` },
    { key: "slack" as const, label: "Slack link", type: "url", autoComplete: "url", preview: `Message ${first} on Slack` },
  ];
  const shown = methods.filter((m) => d.show[m.key] && d[m.key] && !(m.key === "phone" && phoneError));

  return (
    <>
      <PageHeader title="Your profile" actions={<SaveStatus saving={auto.saving} />} />
      <PageBody>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-6">
            <Panel title="Contact info" bodyClassName="flex flex-col gap-4 p-5">
              <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="pm-name">
                Name
                <input id="pm-name" autoComplete="name" value={d.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
              </label>
              {methods.map((m) => (
                <div key={m.key} className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
                  <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`pm-${m.key}`}>
                    {m.label}
                    <input
                      id={`pm-${m.key}`}
                      type={m.type}
                      autoComplete={m.autoComplete}
                      value={d[m.key]}
                      onChange={(e) => set({ [m.key]: e.target.value } as Partial<Contact>)}
                      aria-invalid={m.key === "phone" && !!phoneError}
                      aria-describedby={m.key === "phone" && phoneError ? "pm-phone-error" : undefined}
                      className={inputCls + (m.key === "phone" && phoneError ? " border-danger" : "")}
                    />
                    {m.key === "phone" && phoneError && (
                      <span id="pm-phone-error" role="alert" className="font-normal text-danger">
                        {phoneError} Your number won&apos;t be saved until it&apos;s fixed.
                      </span>
                    )}
                  </label>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-base">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[#0842a0]"
                      checked={d.show[m.key]}
                      onChange={(e) => set({ show: { ...d.show, [m.key]: e.target.checked } })}
                    />
                    Show on survey
                  </label>
                </div>
              ))}
              <p className="rounded-xl bg-brand-wash px-4 py-3 text-base text-brand-ink">
                {shown.length === 0 ? (
                  <>Members won&apos;t see a way to contact you after the survey. Tick &ldquo;Show on survey&rdquo; on at least one.</>
                ) : (
                  <>
                    After the survey, members see: <strong>{shown.map((m) => m.preview).join(", ")}</strong>.
                  </>
                )}
              </p>
            </Panel>
            <TeamsPanel />
          </div>
          <AiPasscodePanel />
        </div>
      </PageBody>
      <LeaveGuard when={auto.saving} onSaveNow={auto.flush} />
    </>
  );
}

function TeamsPanel() {
  const { managerProfile: p, edit, remove } = useStore();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [deleting, setDeleting] = useState<Team | null>(null);
  const setTeams = (msg: string, undone: string, fn: (t: Team[]) => Team[]) =>
    edit(msg, (s) => ({ ...s, managerProfile: { ...s.managerProfile, teams: fn(s.managerProfile.teams) } }), undefined, undone);

  return (
    <Panel
      title="Teams and roles"
      actions={
        !adding && (
          <button type="button" className={btn.secondary} onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} />
            Create team
          </button>
        )
      }
      bodyClassName=""
    >
      {adding && (
        <form
          className="flex flex-wrap items-end gap-3 bg-brand-wash p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setTeams(`${name.trim()} created`, `New team ${name.trim()} undone`, (t) => [...t, { id: `t${Date.now()}`, name: name.trim(), role: "Manager" }]);
            setName("");
            setAdding(false);
          }}
        >
          <label className="flex min-w-0 flex-[1_1_14rem] flex-col gap-1.5 text-sm font-medium" htmlFor="new-team">
            Team name
            <input id="new-team" required autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </label>
          <button type="button" className={btn.ghost} onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="submit" className={btn.primary}>
            Save team
          </button>
        </form>
      )}
      <ul>
        {p.teams.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
            <span className="min-w-0 flex-1 text-h4 font-medium">{t.name}</span>
            <label className="sr-only" htmlFor={`role-${t.id}`}>
              Your role on {t.name}
            </label>
            <select
              id={`role-${t.id}`}
              value={t.role}
              onChange={(e) =>
                setTeams(`Role on ${t.name} changed`, `Role change on ${t.name} undone`, (ts) => ts.map((x) => (x.id === t.id ? { ...x, role: e.target.value as Team["role"] } : x)))
              }
              className={inputCls + " w-auto"}
            >
              <option>Manager</option>
              <option>Member</option>
            </select>
            <button
              type="button"
              className={btn.icon}
              aria-label={t.role === "Manager" ? `Delete ${t.name}` : `Leave ${t.name}`}
              title={t.role === "Manager" ? "Delete team" : "Leave team"}
              onClick={() => setDeleting(t)}
            >
              <Icon name="trash" size={20} />
            </button>
          </li>
        ))}
      </ul>
      <ConfirmDelete
        open={!!deleting}
        title={deleting?.role === "Manager" ? `Delete the ${deleting?.name} team?` : `Leave ${deleting?.name}?`}
        body={
          deleting?.role === "Manager"
            ? "All of its goals, values, trainings, members and survey history will be permanently deleted for everyone on the team."
            : "You'll stop getting its survey and lose access to its trainings. You'd need a new invite to rejoin."
        }
        action={deleting?.role === "Manager" ? "Delete team" : "Leave team"}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const t = deleting!;
          setDeleting(null);
          remove(t.role === "Manager" ? `${t.name} permanently deleted` : `You left ${t.name}`, (s) => ({
            ...s,
            managerProfile: { ...s.managerProfile, teams: s.managerProfile.teams.filter((x) => x.id !== t.id) },
          }));
        }}
      />
    </Panel>
  );
}

function AiPasscodePanel() {
  const ai = useAI();
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(ai.hasPasscode()), [ai]);

  return (
    <Panel title="AI passcode" subtitle="Needed for the AI steps. Saved only in this browser." bodyClassName="flex flex-col gap-3 p-5">
      <p className="text-base" role="status">
        {saved ? "A passcode is saved in this browser." : "No passcode saved yet. You'll be asked the first time AI runs."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btn.secondary}
          onClick={() =>
            ai
              .askPasscode()
              .then(() => setSaved(true))
              .catch((e) => {
                if (!(e instanceof AiCancelled)) throw e;
              })
          }
        >
          {saved ? "Change passcode" : "Enter passcode"}
        </button>
        {saved && (
          <button
            type="button"
            className={btn.ghost}
            onClick={() => {
              ai.forgetPasscode();
              setSaved(false);
            }}
          >
            Forget passcode
          </button>
        )}
      </div>
    </Panel>
  );
}
