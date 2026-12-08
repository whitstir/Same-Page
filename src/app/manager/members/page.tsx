"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import type { Member } from "@/lib/data";
import { Avatar, btn, ConfirmDelete, inputCls, Modal, PageBody, PageHeader, Panel, ShowMore, Tag, useShowMore } from "@/components/ui";
import { Icon } from "@/components/Icon";

export default function MembersPage() {
  const { members, edit, remove, team, managerProfile } = useStore();
  const [emails, setEmails] = useState("");
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [viewAll, setViewAll] = useState(false);
  const paging = useShowMore(members.length, 6);

  const invite = () => {
    const list = emails
      .split(/[,\s]+/)
      .map((e) => e.trim())
      .filter((e) => /.+@.+\..+/.test(e));
    if (!list.length) return;
    edit(
      list.length === 1 ? "Invite sent" : `${list.length} invites sent`,
      (s) => ({
        ...s,
        members: [...s.members, ...list.map((e, k) => ({ id: `m${Date.now()}${k}`, name: e, status: "invite pending" as const }))],
      }),
      undefined,
      // Undoing cancels the invite; say so plainly.
      list.length === 1 ? `Invite to ${list[0]} canceled. Their invite link won't work.` : `${list.length} invites canceled. Their invite links won't work.`,
    );
    setEmails("");
  };

  return (
    <>
      <PageHeader title="Members" meta={`${team.name} · ${members.length + 1} people`} />
      <PageBody>
        <Panel title="Invite people" bodyClassName="flex flex-wrap items-end gap-3 p-5">
          <label className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1.5 text-sm font-medium" htmlFor="invite-emails">
            Email addresses, separated by commas
            <input
              id="invite-emails"
              type="text"
              inputMode="email"
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && invite()}
              className={inputCls}
            />
          </label>
          <button type="button" className={btn.primary} onClick={invite}>
            <Icon name="send" size={18} />
            Send invites
          </button>
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              navigator.clipboard?.writeText(`https://example.com/join/${team.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            <span aria-live="polite">{copied ? "Link copied" : "Copy invite link"}</span>
          </button>
        </Panel>

        <Panel
          title="Team"
          subtitle="Survey status is never shown per person"
          actions={
            <button type="button" className={btn.ghost + " underline underline-offset-[3px]"} onClick={() => setViewAll(true)}>
              View all members
            </button>
          }
          bodyClassName=""
        >
          <ul>
            <ManagerRow name={managerProfile.name} />
            {members.slice(0, paging.visible).map((m) => (
              <MemberRow key={m.id} m={m} onRemove={() => setRemoving(m)} />
            ))}
          </ul>
          <ShowMore more={paging.more} noun={["member", "members"]} onMore={paging.showMore} canFewer={paging.canFewer} onFewer={paging.showFewer} />
        </Panel>
      </PageBody>

      <Modal open={viewAll} onClose={() => setViewAll(false)} title="All members" wide>
        <ul className="max-h-[60vh] overflow-y-auto rounded-2xl bg-surface">
          <ManagerRow name={managerProfile.name} />
          {members.map((m) => (
            <MemberRow key={m.id} m={m} onRemove={() => setRemoving(m)} />
          ))}
        </ul>
        <button type="button" className={btn.primary + " self-end"} onClick={() => setViewAll(false)}>
          Close
        </button>
      </Modal>

      <ConfirmDelete
        open={!!removing}
        title={removing?.status === "invite pending" ? `Cancel the invite to ${removing?.name}?` : `Remove ${removing?.name}?`}
        body={
          removing?.status === "invite pending"
            ? "The invite link they were sent will stop working."
            : "They'll lose access to this team's survey and trainings. Their past answers stay in the team totals."
        }
        action={removing?.status === "invite pending" ? "Cancel invite" : "Remove member"}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const m = removing!;
          setRemoving(null);
          remove(`${m.name} removed`, (s) => ({ ...s, members: s.members.filter((x) => x.id !== m.id) }));
        }}
      />
    </>
  );
}

function MemberRow({ m, onRemove }: { m: Member; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-3 border-t-2 border-canvas px-5 py-2.5 first:border-t-0">
      <Avatar name={m.name} size={40} />
      <span className="min-w-0 flex-1 truncate text-h4 font-medium">{m.name}</span>
      {m.status === "invite pending" ? <Tag tone="warn">Invite pending</Tag> : <Tag>Member</Tag>}
      <button type="button" aria-label={`Remove ${m.name}`} title="Remove" className={btn.icon} onClick={onRemove}>
        <Icon name="trash" size={20} />
      </button>
    </li>
  );
}

// You, the manager: always first, with no remove button.
function ManagerRow({ name }: { name: string }) {
  return (
    <li className="flex items-center gap-3 border-t-2 border-canvas px-5 py-2.5 first:border-t-0">
      <Avatar name={name} size={40} />
      <span className="min-w-0 flex-1 truncate text-h4 font-medium">
        {name} <span className="font-normal text-muted">(you)</span>
      </span>
      <Tag tone="info">Manager</Tag>
      <span aria-hidden="true" className="w-11 flex-none" />
    </li>
  );
}
