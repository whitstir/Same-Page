"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/lib/store";
import { dataSets } from "@/lib/dataSets";
import { Icon, type IconName } from "./Icon";

type NavLink = { href: string; label: string; icon: IconName };

const managerLinks: NavLink[] = [
  { href: "/manager/", label: "Overview", icon: "home" },
  { href: "/manager/trainings/", label: "Trainings", icon: "slides" },
  { href: "/manager/goals/", label: "Team Goals", icon: "chart" },
  { href: "/manager/members/", label: "Members", icon: "users" },
];

const memberLinks: NavLink[] = [
  { href: "/home/", label: "Home", icon: "home" },
];

function norm(pathname: string) {
  return pathname.endsWith("/") ? pathname : pathname + "/";
}

function isActive(pathname: string, href: string) {
  const p = norm(pathname);
  if (href === "/manager/") return p === "/manager/";
  if (href === "/home/") return p === "/home/" || p.startsWith("/checkin/");
  if (href === "/manager/trainings/") return p.startsWith("/manager/training");
  return p.startsWith(href);
}

// "Aligned pages": two pages lined up, with lines of text running across both.
export function Mark({ size = 28, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 28 28">
      <rect x="3" y="6" width="15" height="19" rx="3" fill={onDark ? "#a8c7fa" : "#0b57d0"} opacity={onDark ? 1 : 0.45} />
      <rect x="10" y="3" width="15" height="19" rx="3" fill={onDark ? "#ffffff" : "#0b57d0"} />
      <rect x="6" y="12.5" width="16" height="2.4" rx="1.2" fill={onDark ? "#0842a0" : "#fff"} />
      <rect x="6" y="17" width="10" height="2.4" rx="1.2" fill={onDark ? "#0842a0" : "#fff"} />
    </svg>
  );
}

export function TopNav() {
  const pathname = usePathname() || "/";
  const role = pathname.startsWith("/manager") ? "manager" : pathname === "/" ? null : "member";
  const links = role === "manager" ? managerLinks : role === "member" ? memberLinks : [];
  const p = norm(pathname);
  const onProfile = p === "/manager/profile/" || p === "/profile/";

  return (
    <>
      <header className="sticky top-0 z-30 bg-nav text-nav-text shadow-[0_1px_3px_rgba(0,0,0,0.2)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link
            href={role === "member" ? "/home/" : role === "manager" ? "/manager/" : "/"}
            className="flex min-h-11 items-center gap-2.5 text-nav-text no-underline hover:text-nav-text"
          >
            <Mark onDark />
            <span className="font-logo text-[1.3rem] font-semibold tracking-tight">SamePage</span>
          </Link>
          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 md:flex">
            {links.map((l) => {
              const on = !onProfile && isActive(pathname, l.href);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={on ? "page" : undefined}
                  className={
                    "flex items-center border-b-[3px] px-3 pt-[3px] text-base font-medium no-underline transition-colors " +
                    (on ? "border-nav-accent text-nav-accent hover:text-nav-accent" : "border-transparent text-nav-muted hover:text-nav-text hover:border-nav-muted/50")
                  }
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">{role && <UserMenu role={role} onProfile={onProfile} />}</div>
        </div>
      </header>
      {/* The bottom tab bar is only worth showing with more than one place to go. */}
      {links.length > 1 && (
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-[4.5rem] border-t border-line bg-canvas md:hidden">
          {links.map((l) => {
            const on = !onProfile && isActive(pathname, l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={
                  "flex flex-1 flex-col items-center justify-center gap-1 text-sm font-medium no-underline " +
                  (on ? "text-brand" : "text-muted hover:text-ink")
                }
              >
                <span className={"flex h-8 w-14 items-center justify-center rounded-full " + (on ? "bg-brand-soft" : "")}>
                  <Icon name={l.icon} size={22} />
                </span>
                {l.label}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}

function UserMenu({ role, onProfile }: { role: "manager" | "member"; onProfile: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { reset, managerProfile, memberProfile, dataSet, switchDataSet } = useStore();
  const router = useRouter();
  const name = role === "manager" ? managerProfile.name : memberProfile.name;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item = "flex min-h-12 w-full items-center gap-3 px-4 text-left text-base text-ink no-underline hover:bg-surface hover:text-ink";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        onClick={() => setOpen(!open)}
        className={
          "flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-base hover:bg-nav-raised " +
          (onProfile ? "bg-nav-raised ring-2 ring-white" : "")
        }
      >
        <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-sm font-medium text-brand">
          {initials}
        </span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block font-medium">{name}</span>
          <span className="block text-sm text-nav-muted">{role === "manager" ? "Manager" : "Member"}</span>
        </span>
        <Icon name="chevronDown" size={18} className="text-nav-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl bg-field py-2 text-ink shadow-[0_2px_6px_2px_rgba(60,64,67,0.15),0_1px_2px_rgba(60,64,67,0.3)]">
          <Link role="menuitem" href={role === "manager" ? "/manager/profile/" : "/profile/"} onClick={() => setOpen(false)} className={item}>
            <Icon name="users" size={20} className="text-muted" />
            Profile
          </Link>
          <Link role="menuitem" href={role === "manager" ? "/home/" : "/manager/"} onClick={() => setOpen(false)} className={item}>
            <Icon name="chevronRight" size={20} className="text-muted" />
            Switch to {role === "manager" ? "member" : "manager"} view
          </Link>
          <div role="separator" className="my-1 border-t border-line" />
          <div role="group" aria-labelledby="demo-data-label">
            <p id="demo-data-label" className="px-4 pb-1 pt-2 text-sm text-muted">
              Demo data
            </p>
            {dataSets.map((d) => (
              <button
                key={d.id}
                role="menuitemradio"
                aria-checked={d.id === dataSet}
                type="button"
                onClick={() => {
                  if (d.id !== dataSet) switchDataSet(d.id);
                  setOpen(false);
                  router.push(role === "manager" ? "/manager/" : "/home/");
                }}
                className={item}
              >
                <span aria-hidden="true" className="flex w-5 justify-center text-brand">
                  {d.id === dataSet ? "✓" : ""}
                </span>
                {d.label}
              </button>
            ))}
          </div>
          <div role="separator" className="my-1 border-t border-line" />
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              reset();
              setOpen(false);
              router.push(role === "manager" ? "/manager/" : "/home/");
            }}
            className={item}
          >
            <Icon name="close" size={20} className="text-muted" />
            Reset demo data
          </button>
          <Link role="menuitem" href="/" onClick={() => setOpen(false)} className={item}>
            <Icon name="chevronLeft" size={20} className="text-muted" />
            Sign out
          </Link>
        </div>
      )}
    </div>
  );
}
