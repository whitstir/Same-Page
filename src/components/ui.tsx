"use client";

import Link from "next/link";
import { cloneElement, useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "./Icon";

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-base font-medium no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap";
export const btn = {
  // Main actions: warm orange with bold white text (icons drawn heavier to match).
  primary: `${base.replace("font-medium", "font-bold")} bg-pop text-pop-ink [&_svg]:stroke-[2.6] hover:bg-pop-hover hover:text-pop-ink`,
  // Tonal: light blue fill, no outline.
  secondary: `${base} bg-brand-soft text-brand-ink hover:bg-[#c2d7f7] hover:text-brand-ink`,
  outline: `${base} bg-brand-soft text-brand-ink hover:bg-[#c2d7f7] hover:text-brand-ink`,
  danger: `${base} bg-danger text-white hover:bg-[#601410] hover:text-white`,
  dangerText: `${base} px-4 text-danger hover:bg-danger-soft hover:text-danger`,
  ghost: `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-base font-medium text-brand no-underline hover:bg-brand-wash hover:text-brand-ink disabled:opacity-40 disabled:hover:bg-transparent`,
  icon: `inline-flex h-11 w-11 flex-none items-center justify-center rounded-full text-muted hover:bg-subtle hover:text-ink disabled:opacity-40 disabled:hover:bg-transparent`,
};

// Compact buttons for tight spaces (the AI side panel).
const smallBase = base.replace("min-h-11", "min-h-8").replace("gap-2", "gap-1.5").replace("px-5", "px-3").replace("text-base", "text-sm");
export const btnSm = {
  primary: btn.primary.replace(base.replace("font-medium", "font-bold"), smallBase.replace("font-medium", "font-bold")),
  secondary: btn.secondary.replace(base, smallBase),
};

export const inputCls =
  "min-h-11 w-full rounded-lg border border-line-strong bg-field px-3.5 text-base text-ink placeholder:text-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand";

export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
}: {
  href: string;
  variant?: keyof typeof btn;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`${btn[variant]} ${className}`}>
      {children}
    </Link>
  );
}

// Page title and its main actions, on the white canvas.
export function PageHeader({
  title,
  titleAside,
  meta,
  back,
  actions,
  narrow,
}: {
  title: string;
  titleAside?: React.ReactNode; // shown on the same line as the title, in its own font
  meta?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  narrow?: boolean;
}) {
  return (
    <div className={`mx-auto flex flex-wrap items-end justify-between gap-4 px-4 pt-8 sm:px-6 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>
      <div className="flex min-w-0 flex-col gap-1">
        {back && (
          <Link href={back.href} className="inline-flex min-h-11 items-center gap-1 text-base text-muted no-underline hover:text-ink">
            <Icon name="chevronLeft" size={18} />
            {back.label}
          </Link>
        )}
        {titleAside ? (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 className="text-h1 font-medium leading-tight tracking-tight">{title}</h1>
            <span className="text-base text-muted">{titleAside}</span>
          </div>
        ) : (
          <h1 className="text-h1 font-medium leading-tight tracking-tight">{title}</h1>
        )}
        {meta && <div className="text-base text-muted">{meta}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageBody({ children, narrow, className = "" }: { children: React.ReactNode; narrow?: boolean; className?: string }) {
  return (
    <div className={`mx-auto flex flex-col gap-6 px-4 py-6 sm:px-6 ${narrow ? "max-w-3xl" : "max-w-6xl"} ${className}`}>
      {children}
    </div>
  );
}

// A filled card: light-blue surface, rounded, no outline. Optional header
// row with a title and actions, shown above the card.
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = "",
  bodyClassName = "p-5",
  headingLevel = 2,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  headingLevel?: 2 | 3;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  // The title sits just above the filled box, not inside it, so headings read
  // as labels for the group rather than as one of its items.
  return (
    <section className={`relative flex min-w-0 flex-col gap-2 ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
          <div className="min-w-0">
            {title && <H className="text-h3 font-medium">{title}</H>}
            {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={`relative min-w-0 overflow-hidden rounded-2xl bg-surface ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, detail, icon }: { label: string; value: React.ReactNode; detail?: React.ReactNode; icon?: IconName }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-5 py-4">
      <div className="flex items-center gap-2 text-sm font-medium text-muted">
        {icon && <Icon name={icon} size={16} />}
        {label}
      </div>
      <div className="text-h2 font-medium leading-tight tracking-tight">{value}</div>
      {detail && <div className="text-sm text-muted">{detail}</div>}
    </div>
  );
}

const tones = {
  neutral: "bg-subtle text-ink border-transparent",
  brand: "bg-brand-soft text-brand-ink border-transparent",
  good: "bg-good-soft text-good border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
  info: "bg-info-soft text-info border-transparent",
};
export function Tag({ tone = "neutral", children }: { tone?: keyof typeof tones; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-medium ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="modal-title"
      className={`m-auto mb-0 w-full rounded-t-3xl border-0 bg-field p-0 text-ink shadow-2xl backdrop:bg-black/50 sm:mb-auto sm:rounded-3xl ${wide ? "max-w-3xl" : "max-w-lg"}`}
    >
      <div className="flex items-center justify-between px-6 pb-1 pt-5">
        <h2 id="modal-title" className="text-h2 font-medium">
          {title}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close" className={btn.icon}>
          <Icon name="close" />
        </button>
      </div>
      <div className="flex flex-col gap-4 px-6 pb-6 pt-3">{children}</div>
    </dialog>
  );
}

// A minutes field that can be cleared while typing (so typing "2" over "1"
// gives 2, not 12). It only clamps to the allowed range when you leave it.
export function MinutesInput({
  value,
  onChange,
  min = 1,
  max = 60,
  className = "",
  ...rest
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max">) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={focused ? text : String(value)}
      onFocus={(e) => {
        setText(String(value));
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, "").slice(0, 3);
        setText(t);
        const n = Number(t);
        if (t !== "" && n >= min && n <= max) onChange(n);
      }}
      onBlur={() => {
        setFocused(false);
        const n = Number(text);
        onChange(text === "" || Number.isNaN(n) ? value : Math.min(max, Math.max(min, n)));
      }}
      className={className}
    />
  );
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
      {children}
    </label>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials = name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className="inline-flex flex-none items-center justify-center rounded-full bg-brand-soft font-medium text-brand-ink"
    >
      {initials}
    </span>
  );
}

// Delete confirmation. Every delete in the app goes through this: it names
// what will be deleted and says it's permanent before anything happens.
export function ConfirmDelete({
  open,
  title,
  body,
  action,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: React.ReactNode;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <p className="text-base leading-relaxed text-muted">{body}</p>
      <p className="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-3 text-base font-medium text-danger">
        <Icon name="trash" size={18} />
        This is permanent. It can&apos;t be undone.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.secondary} onClick={onCancel} autoFocus>
          Cancel
        </button>
        <button type="button" className={btn.danger} onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Modal>
  );
}

// "Saving…" / "All changes saved" for autosaving forms.
export function SaveStatus({ saving }: { saving: boolean }) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-base text-muted">
      <span aria-hidden="true" className={"h-2.5 w-2.5 rounded-full " + (saving ? "bg-warn" : "bg-good")} />
      {saving ? "Saving…" : "All changes saved"}
    </span>
  );
}

// "Show 3 more" list paging. Lists start at `step` items and grow by `step`.
export function useShowMore(total: number, step = 3) {
  const [shown, setShown] = useState(step);
  const visible = Math.min(shown, total);
  return {
    visible,
    more: Math.min(step, total - visible),
    showMore: () => setShown((n) => n + step),
    showFewer: () => setShown(step),
    canFewer: visible > step,
  };
}

export function ShowMore({
  more,
  noun,
  onMore,
  canFewer,
  onFewer,
}: {
  more: number;
  noun: [string, string];
  onMore: () => void;
  canFewer: boolean;
  onFewer: () => void;
}) {
  if (more <= 0 && !canFewer) return null;
  return (
    <div className="flex flex-wrap justify-center gap-2 px-5 py-2">
      {more > 0 && (
        <button type="button" className={btn.ghost} onClick={onMore}>
          Show {more} more {more === 1 ? noun[0] : noun[1]}
        </button>
      )}
      {canFewer && (
        <button type="button" className={btn.ghost} onClick={onFewer}>
          Show fewer
        </button>
      )}
    </div>
  );
}

// A small tooltip shown on hover and on keyboard focus (the native title
// attribute doesn't show on focus). The text is also the control's description.
export function Tip({ text, children }: { text: string; children: React.ReactElement<{ "aria-describedby"?: string }> }) {
  const id = useId();
  if (!text) return children;
  return (
    <span className="group relative inline-flex">
      {cloneElement(children, { "aria-describedby": id })}
      <span
        id={id}
        role="tooltip"
        className="pointer-events-none absolute left-1/2 top-full z-40 mt-2 w-max max-w-64 -translate-x-1/2 rounded-md bg-ink px-2.5 py-1.5 text-sm text-white opacity-0 shadow-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
