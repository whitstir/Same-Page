"use client";

// The team's AI rules: the editor (in Team settings) and a dialog that edits
// them from anywhere, so a manager making a training doesn't lose their place.

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { defaultRules, type AiRule, type TeamSetup } from "@/lib/data";
import { btn, inputCls, Modal, SaveStatus } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { useAutosave } from "@/components/autosave";

/** Edit the team's AI rules in a dialog; changes save as you type. */
export function AiRulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { team, edit } = useStore();
  const auto = useAutosave<TeamSetup>(team, (d) => edit("AI rules saved", (s) => ({ ...s, team: { ...s.team, rules: d.rules } }), "team-settings"));
  const { reset } = auto;
  useEffect(() => reset(team), [team, reset]);
  const close = () => {
    auto.flush();
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title="AI rules">
      <SaveStatus saving={auto.saving} />
      <RulesEditor rules={auto.draft.rules} onChange={(rules) => auto.change((d) => ({ ...d, rules }))} />
      <button type="button" className={btn.primary + " self-end"} onClick={close}>
        Done
      </button>
    </Modal>
  );
}

// The rules the AI follows for every training. A training's own instructions win over these.
export function RulesEditor({ rules, onChange }: { rules: AiRule[]; onChange: (r: AiRule[]) => void }) {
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
