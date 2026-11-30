"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";
import { defaultRules, weeklySummaries, reminderOptions, surveyCloseOptions, surveyOpenOptions, type AiRule, type Goal, type TeamSetup } from "@/lib/data";
import { themeList, type ThemeId } from "@/lib/themes";
import { btn, ConfirmDelete, inputCls, Modal, PageBody, PageHeader, SaveStatus, ShowMore, useShowMore } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { GoalChart, Sparkline, VALUE_ACCENT, weekIndex } from "@/components/GoalChart";
import { useAutosave } from "@/components/autosave";

type Kind = Goal["kind"];
const words = (k: Kind) => (k === "goal" ? { one: "goal", many: "goals", Title: "Goals" } : { one: "value", many: "values", Title: "Values" });

export default function TeamGoalsPage() {
  const { undo, redo, canUndo, canRedo } = useStore();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // "Edit in Team settings" links here with ?settings=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("settings")) setSettingsOpen(true);
  }, []);

  return (
    <>
      <PageHeader
        title="Team Goals"
        actions={
          <>
            <button type="button" className={btn.secondary} onClick={undo} disabled={!canUndo} aria-keyshortcuts="Control+Z">
              <Icon name="undo" size={18} />
              Undo
            </button>
            <button type="button" className={btn.secondary} onClick={redo} disabled={!canRedo} aria-keyshortcuts="Control+Shift+Z">
              <Icon name="redo" size={18} />
              Redo
            </button>
            <button type="button" className={btn.secondary} onClick={() => setSettingsOpen(true)}>
              <Icon name="settings" size={18} />
              Team settings
            </button>
          </>
        }
      />
      <PageBody>
        <WeeklySummaries />
        <GoalSection kind="goal" />
        <GoalSection kind="core value" />
      </PageBody>
      <TeamSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

function GoalSection({ kind }: { kind: Kind }) {
  const { goals, trainings, edit, remove } = useStore();
  const w = words(kind);
  const isValue = kind === "core value";
  const chartColor = isValue ? VALUE_ACCENT : undefined;
  const list = goals.filter((g) => g.kind === kind && !g.archived);
  const paging = useShowMore(list.length);
  const [editing, setEditing] = useState<string | null>(null); // goal id or "new"
  const [open, setOpen] = useState<string | null>(null); // expanded chart
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [viewAll, setViewAll] = useState(false);
  const markers = trainings
    .filter((t) => t.status === "completed" && t.discussionDate)
    .map((t) => ({ topic: t.topic, week: weekIndex(t.discussionDate!) }))
    .filter((t) => t.week >= 0);

  const save = (id: string | null, v: { title: string; description: string; kind: Kind }) => {
    if (id === null) {
      edit(`${w.one[0].toUpperCase() + w.one.slice(1)} added`, (s) => ({
        ...s,
        goals: [...s.goals, { id: `g${Date.now()}`, history: [], ...v }],
      }));
    } else {
      edit(`"${v.title}" saved`, (s) => ({ ...s, goals: s.goals.map((g) => (g.id === id ? { ...g, ...v } : g)) }));
    }
    setEditing(null);
  };

  return (
    <section aria-labelledby={`h-${kind}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id={`h-${kind}`} className={"text-[1.6rem] font-medium leading-tight " + (isValue ? "text-value" : "text-brand")}>
          {w.Title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn.ghost + " underline underline-offset-[3px]"} onClick={() => setViewAll(true)}>
            View all {w.many}
          </button>
          <button type="button" className={btn.secondary} onClick={() => setEditing("new")}>
            <Icon name="plus" size={18} />
            Add {w.one}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-surface">
        {editing === "new" && (
          <GoalForm kind={kind} onCancel={() => setEditing(null)} onSave={(v) => save(null, v)} />
        )}
        {list.length === 0 && editing !== "new" && (
          <p className="px-5 py-6 text-base text-muted">No {w.many} yet. Add one so members can rate it in the weekly survey.</p>
        )}
        <ul className="flex flex-col">
          {list.slice(0, paging.visible).map((g) => {
            if (editing === g.id)
              return (
                <li key={g.id} className="border-t-2 border-canvas first:border-t-0">
                  <GoalForm kind={kind} goal={g} onCancel={() => setEditing(null)} onSave={(v) => save(g.id, v)} />
                </li>
              );
            const score = g.history[g.history.length - 1];
            const prev = g.history[g.history.length - 2] ?? score;
            const d = score != null ? score - prev : 0;
            const expanded = open === g.id;
            return (
              <li key={g.id} className="border-t-2 border-canvas first:border-t-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 sm:flex-nowrap">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`chart-${g.id}`}
                    onClick={() => setOpen(expanded ? null : g.id)}
                    className="flex min-h-11 min-w-0 flex-[1_1_100%] items-center gap-3 rounded-lg text-left sm:flex-1"
                  >
                    <Icon name={expanded ? "chevronDown" : "chevronRight"} size={20} className="flex-none text-muted" />
                    <span className="min-w-0">
                      <span className="block text-lg font-medium">{g.title}</span>
                      {g.description && <span className="block text-base text-muted">{g.description}</span>}
                    </span>
                  </button>
                  <Sparkline values={g.history} color={chartColor} />
                  <span className="flex-1 whitespace-nowrap pl-8 sm:w-32 sm:flex-none sm:pl-0 sm:text-right">
                    <span className="block text-xl font-medium">{score != null ? score.toFixed(1) : "–"}</span>
                    <span className={"block text-sm " + (d > 0.05 ? "text-good" : d < -0.05 ? "text-warn" : "text-muted")}>
                      {score == null ? "No ratings" : `${d > 0.05 ? "+" : d < -0.05 ? "−" : ""}${Math.abs(d).toFixed(1)} this week`}
                    </span>
                  </span>
                  <button type="button" className={btn.ghost} onClick={() => setEditing(g.id)} aria-label={`Adjust wording of ${g.title}`}>
                    Adjust wording
                  </button>
                  <button type="button" className={btn.icon} onClick={() => setDeleting(g)} aria-label={`Delete ${g.title}`} title="Delete">
                    <Icon name="trash" size={20} />
                  </button>
                </div>
                {expanded && (
                  <div id={`chart-${g.id}`} className="px-5 pb-4 pl-14">
                    <GoalChart values={g.history} title={g.title} markers={markers} color={chartColor} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <ShowMore
          more={paging.more}
          noun={[w.one, w.many]}
          onMore={paging.showMore}
          canFewer={paging.canFewer}
          onFewer={paging.showFewer}
        />
      </div>

      <ViewAll open={viewAll} onClose={() => setViewAll(false)} title={`All ${w.many}`} items={list} />
      <ConfirmDelete
        open={!!deleting}
        title={`Delete "${deleting?.title}"?`}
        body={`This ${w.one} and all of its weekly ratings will be permanently deleted. Members will stop seeing it in the survey.`}
        action={`Delete ${w.one}`}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const g = deleting!;
          setDeleting(null);
          remove(`"${g.title}" permanently deleted`, (s) => ({ ...s, goals: s.goals.filter((x) => x.id !== g.id) }));
        }}
      />
    </section>
  );
}

function GoalForm({
  kind,
  goal,
  onSave,
  onCancel,
}: {
  kind: Kind;
  goal?: Goal;
  onSave: (v: { title: string; description: string; kind: Kind }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [k, setK] = useState<Kind>(goal?.kind ?? kind);
  const id = goal?.id ?? `new-${kind.replace(" ", "")}`;
  const w = words(kind);
  return (
    <form
      className="flex flex-col gap-3 bg-brand-wash p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) onSave({ title: title.trim(), description: description.trim(), kind: k });
      }}
    >
      <h3 className="text-lg font-medium">{goal ? "Adjust wording" : `New ${w.one}`}</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-title`}>
          Title
          <input id={`${id}-title`} required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-kind`}>
          Type
          <select id={`${id}-kind`} value={k} disabled={!!goal} onChange={(e) => setK(e.target.value as Kind)} className={inputCls}>
            <option value="goal">Goal</option>
            <option value="core value">Value</option>
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor={`${id}-desc`}>
        What it means
        <input id={`${id}-desc`} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className={btn.ghost} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btn.primary}>
          Save {w.one}
        </button>
      </div>
    </form>
  );
}

function ViewAll({ open, onClose, title, items }: { open: boolean; onClose: () => void; title: string; items: Goal[] }) {
  const [q, setQ] = useState("");
  const shown = useMemo(
    () => items.filter((g) => (g.title + " " + g.description).toLowerCase().includes(q.trim().toLowerCase())),
    [items, q],
  );
  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="viewall-search">
        Search
        <input id="viewall-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} className={inputCls} />
      </label>
      <p className="text-sm text-muted" aria-live="polite">
        {shown.length} of {items.length}
      </p>
      <ul className="flex max-h-[55vh] flex-col overflow-y-auto rounded-2xl bg-surface">
        {shown.map((g) => {
          const score = g.history[g.history.length - 1];
          return (
            <li key={g.id} className="flex items-center gap-3 border-t-2 border-canvas px-5 py-3 first:border-t-0">
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium">{g.title}</span>
                {g.description && <span className="block text-sm text-muted">{g.description}</span>}
              </span>
              <span className="text-lg font-medium">{score != null ? score.toFixed(1) : "–"}</span>
            </li>
          );
        })}
      </ul>
      <button type="button" className={btn.primary + " self-end"} onClick={onClose}>
        Close
      </button>
    </Modal>
  );
}

function TeamSettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { team, edit, remove } = useStore();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const auto = useAutosave<TeamSetup>(team, (d) => edit("Team settings saved", (s) => ({ ...s, team: d }), "team-settings"));
  const { reset } = auto;
  useEffect(() => reset(team), [team, reset]);
  const set = (patch: Partial<TeamSetup>) => auto.change((d) => ({ ...d, ...patch }));
  const field = "flex flex-col gap-1.5 text-sm font-medium";

  return (
    <>
      <Modal
        open={open && !deleting}
        onClose={() => {
          auto.flush();
          onClose();
        }}
        title="Team settings"
      >
        <SaveStatus saving={auto.saving} />
        <label className={field} htmlFor="ts-name">
          Team name
          <input id="ts-name" value={auto.draft.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
        </label>
        <label className={field} htmlFor="ts-desc">
          Description
          <textarea
            id="ts-desc"
            rows={2}
            value={auto.draft.description}
            onChange={(e) => set({ description: e.target.value })}
            className={inputCls + " py-2.5"}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={field} htmlFor="ts-open">
            Survey opens
            <select id="ts-open" value={auto.draft.surveyOpens} onChange={(e) => set({ surveyOpens: e.target.value })} className={inputCls}>
              {surveyOpenOptions.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className={field} htmlFor="ts-close">
            Survey closes
            <select id="ts-close" value={auto.draft.surveyCloses} onChange={(e) => set({ surveyCloses: e.target.value })} className={inputCls}>
              {surveyCloseOptions.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        </div>
        <label className={field} htmlFor="ts-reminder">
          Survey reminder for members
          <select id="ts-reminder" value={auto.draft.reminder} onChange={(e) => set({ reminder: e.target.value })} className={inputCls} aria-describedby="ts-reminder-hint">
            {reminderOptions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <span id="ts-reminder-hint" className="font-normal text-muted">
            Everyone on the team gets this reminder.
          </span>
        </label>
        <label className={field} htmlFor="ts-theme">
          Default slide theme
          <select id="ts-theme" value={auto.draft.theme} onChange={(e) => set({ theme: e.target.value as ThemeId })} className={inputCls} aria-describedby="ts-theme-hint">
            {themeList.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span id="ts-theme-hint" className="font-normal text-muted">
            New trainings start with this theme. Each training can change it in the editor.
          </span>
        </label>
        <RulesEditor rules={auto.draft.rules} onChange={(rules) => set({ rules })} />
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface p-4">
          <span className="text-base text-muted">Deleting the team removes its goals, trainings and survey history.</span>
          <button type="button" className={btn.dangerText} onClick={() => setDeleting(true)}>
            <Icon name="trash" size={18} />
            Delete team
          </button>
        </div>
        <button
          type="button"
          className={btn.primary + " self-end"}
          onClick={() => {
            auto.flush();
            onClose();
          }}
        >
          Done
        </button>
      </Modal>
      <ConfirmDelete
        open={deleting}
        title={`Delete the ${team.name} team?`}
        body="All of its goals, values, trainings, members and survey history will be permanently deleted for everyone on the team."
        action="Delete team"
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false);
          onClose();
          remove(`${team.name} permanently deleted`, (s) => ({
            ...s,
            goals: [],
            trainings: [],
            members: [],
            team: { ...s.team, name: "", description: "" },
            managerProfile: { ...s.managerProfile, teams: s.managerProfile.teams.filter((t) => t.name !== s.team.name) },
          }));
          router.push("/manager/");
        }}
      />
    </>
  );
}

// Past weeks' team summaries, newest first, 3 at a time.
function WeeklySummaries() {
  const paging = useShowMore(weeklySummaries.length);
  return (
    <section aria-labelledby="h-weekly" className="flex flex-col gap-3">
      <h2 id="h-weekly" className="text-[1.6rem] font-medium leading-tight">
        Weekly summaries
      </h2>
      <div className="overflow-hidden rounded-2xl bg-surface">
        <ul className="flex flex-col">
          {weeklySummaries.slice(0, paging.visible).map((s) => (
            <li key={s.week} className="border-t-2 border-canvas px-5 py-3 first:border-t-0">
              <p className="text-sm text-muted">Week of {s.week}</p>
              <p className="text-lg">
                <span className="font-medium">Top need:</span> {s.topNeed}
              </p>
              <details className="group">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full text-base font-medium text-brand">
                  <Icon name="chevronRight" size={18} className="transition-transform group-open:rotate-90" />
                  Show wins, friction and issues
                </summary>
                <div className="mt-2 grid gap-0.5 overflow-hidden rounded-xl md:grid-cols-3">
                  {(
                    [
                      ["Wins", s.wins],
                      ["Friction", s.friction],
                      ["Issues raised", s.issues],
                    ] as const
                  ).map(([title, items]) => (
                    <div key={title} className="bg-canvas p-4">
                      <h3 className="mb-2 text-base font-medium">{title}</h3>
                      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-base leading-relaxed">
                        {items.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </details>
            </li>
          ))}
        </ul>
        <ShowMore
          more={paging.more}
          noun={["week", "weeks"]}
          onMore={paging.showMore}
          canFewer={paging.canFewer}
          onFewer={paging.showFewer}
        />
      </div>
    </section>
  );
}

// The rules the AI follows for every training. A training's own instructions win over these.
function RulesEditor({ rules, onChange }: { rules: AiRule[]; onChange: (r: AiRule[]) => void }) {
  const [adding, setAdding] = useState("");
  const patch = (id: string, p: Partial<AiRule>) => onChange(rules.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <section aria-labelledby="ts-rules" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 id="ts-rules" className="text-base font-medium">
            AI rules
          </h3>
          <p className="text-sm text-muted">The AI follows these for every training, unless a training&apos;s own instructions say otherwise.</p>
        </div>
        <button type="button" className={btn.ghost} onClick={() => onChange(defaultRules)}>
          Reset to defaults
        </button>
      </div>
      <ul className="flex flex-col gap-2">
        {rules.map((r, k) => (
          <li key={r.id} className="flex items-start gap-3 rounded-xl bg-surface p-3">
            <input
              type="checkbox"
              checked={r.on}
              onChange={(e) => patch(r.id, { on: e.target.checked })}
              aria-label={`Rule ${k + 1} on`}
              className="mt-2.5 h-5 w-5 flex-none accent-[#0842a0]"
            />
            <label className="sr-only" htmlFor={`rule-${r.id}`}>
              Rule {k + 1}
            </label>
            <textarea
              id={`rule-${r.id}`}
              rows={Math.max(2, Math.ceil(r.text.length / 60))}
              value={r.text}
              onChange={(e) => patch(r.id, { text: e.target.value })}
              className={inputCls + " py-2 " + (r.on ? "" : "text-muted")}
            />
            {!r.builtIn && (
              <button type="button" className={btn.icon} aria-label={`Remove rule ${k + 1}`} title="Remove rule" onClick={() => onChange(rules.filter((x) => x.id !== r.id))}>
                <Icon name="trash" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!adding.trim()) return;
          onChange([...rules, { id: `r${Date.now()}`, text: adding.trim(), on: true, builtIn: false }]);
          setAdding("");
        }}
      >
        <label className="flex min-w-0 flex-[1_1_16rem] flex-col gap-1.5 text-sm font-medium" htmlFor="rule-new">
          Add a rule
          <input
            id="rule-new"
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            placeholder="e.g. Always end with one thing to try this week."
            className={inputCls + " font-normal"}
          />
        </label>
        <button type="submit" className={btn.secondary} disabled={!adding.trim()}>
          <Icon name="plus" size={18} />
          Add rule
        </button>
      </form>
    </section>
  );
}
