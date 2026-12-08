"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { phoneProblem, type MemberProfile } from "@/lib/data";
import { btn, ConfirmDelete, inputCls, PageBody, PageHeader, Panel, SaveStatus } from "@/components/ui";
import { LeaveGuard, useAutosave } from "@/components/autosave";

type Info = Pick<MemberProfile, "name" | "email" | "phone">;
type Team = MemberProfile["teams"][number];

export default function MemberProfilePage() {
  const { memberProfile: p, edit, remove } = useStore();
  const router = useRouter();
  const auto = useAutosave<Info>({ name: p.name, email: p.email, phone: p.phone }, (d) =>
    // A phone number that isn't valid isn't saved; the last good one stays.
    edit("Profile saved", (s) => ({ ...s, memberProfile: { ...s.memberProfile, ...d, phone: phoneProblem(d.phone) ? s.memberProfile.phone : d.phone } }), "member-profile", "Profile change undone"),
  );
  const { reset } = auto;
  // An invalid phone number stays in the box (with its error) after the save.
  useEffect(() => reset((cur) => ({ name: p.name, email: p.email, phone: phoneProblem(cur.phone) ? cur.phone : p.phone })), [p, reset]);
  const set = (patch: Partial<Info>) => auto.change((d) => ({ ...d, ...patch }));
  const [leaving, setLeaving] = useState<Team | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const field = "flex flex-col gap-1.5 text-sm font-medium";
  const phoneError = phoneProblem(auto.draft.phone);

  return (
    <>
      <PageHeader title="Your profile" actions={<SaveStatus saving={auto.saving} />} narrow />
      <PageBody narrow>
        <Panel title="Your info" bodyClassName="flex flex-col gap-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field} htmlFor="mp-name">
              Name
              <input id="mp-name" autoComplete="name" value={auto.draft.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
            </label>
            <label className={field} htmlFor="mp-email">
              Email
              <input
                id="mp-email"
                type="email"
                autoComplete="email"
                value={auto.draft.email}
                onChange={(e) => set({ email: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>
          <label className={field} htmlFor="mp-phone">
            Phone (optional)
            <input
              id="mp-phone"
              type="tel"
              autoComplete="tel"
              value={auto.draft.phone}
              onChange={(e) => set({ phone: e.target.value })}
              aria-invalid={!!phoneError}
              aria-describedby={phoneError ? "mp-phone-error" : undefined}
              className={inputCls + (phoneError ? " border-danger" : "")}
            />
            {phoneError && (
              <span id="mp-phone-error" role="alert" className="font-normal text-danger">
                {phoneError} Your number won&apos;t be saved until it&apos;s fixed.
              </span>
            )}
          </label>
        </Panel>

        <Panel title="Your teams" bodyClassName="">
          {p.teams.length === 0 ? (
            <p className="px-5 py-5 text-base text-muted">You&apos;re not on any teams. Ask a manager for an invite link.</p>
          ) : (
            <ul>
              {p.teams.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
                  <span className="min-w-0 flex-1">
                    <span className="block text-h4 font-medium">{t.name}</span>
                    <span className="block text-base text-muted">Manager: {t.manager}</span>
                  </span>
                  <button type="button" className={btn.dangerText} onClick={() => setLeaving(t)}>
                    Leave team
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel bodyClassName="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="text-h3 font-medium">Delete account</h2>
            <p className="text-base text-muted">Removes your profile, team memberships and past summaries.</p>
          </div>
          <button type="button" className={btn.dangerText} onClick={() => setDeletingAccount(true)}>
            Delete account
          </button>
        </Panel>
      </PageBody>

      <ConfirmDelete
        open={!!leaving}
        title={`Leave ${leaving?.name}?`}
        body="You'll stop getting its survey and lose access to its trainings. You'd need a new invite to rejoin."
        action="Leave team"
        onCancel={() => setLeaving(null)}
        onConfirm={() => {
          const t = leaving!;
          setLeaving(null);
          remove(`You left ${t.name}`, (s) => ({
            ...s,
            memberProfile: { ...s.memberProfile, teams: s.memberProfile.teams.filter((x) => x.id !== t.id) },
          }));
        }}
      />
      <ConfirmDelete
        open={deletingAccount}
        title="Delete your account?"
        body="Your profile, team memberships and past survey summaries will be permanently deleted."
        action="Delete account"
        onCancel={() => setDeletingAccount(false)}
        onConfirm={() => {
          setDeletingAccount(false);
          remove("Account permanently deleted", (s) => ({
            ...s,
            memberProfile: { name: "", email: "", phone: "", teams: [] },
            mySurveys: [],
          }));
          router.push("/");
        }}
      />
      <LeaveGuard when={auto.saving} onSaveNow={auto.flush} />
    </>
  );
}
