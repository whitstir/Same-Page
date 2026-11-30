import Link from "next/link";
import { Icon, type IconName } from "@/components/Icon";
import { Mark } from "@/components/Nav";

const options: { href: string; title: string; detail: string; icon: IconName }[] = [
  {
    href: "/checkin/",
    title: "Team member",
    detail: "Weekly survey and past team trainings",
    icon: "checkCircle",
  },
  {
    href: "/manager/",
    title: "Manager",
    detail: "Team summary, trainings, team goals and members",
    icon: "chart",
  },
];

export default function Home() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-56px)] max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <Mark size={44} />
        <h1 className="text-h1 font-medium tracking-tight">Welcome to SamePage</h1>
        <p className="text-h4 text-muted">Anonymous weekly surveys that turn into short team discussions.</p>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="px-1 text-base font-medium text-muted">Continue as</h2>
        <ul className="flex flex-col overflow-hidden rounded-2xl bg-surface">
          {options.map((o) => (
            <li key={o.href} className="border-t-2 border-canvas first:border-t-0">
              <Link href={o.href} className="flex items-center gap-4 px-5 py-4 text-ink no-underline hover:bg-subtle hover:text-ink">
                <span aria-hidden="true" className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                  <Icon name={o.icon} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-h4 font-medium">{o.title}</span>
                  <span className="text-sm text-muted">{o.detail}</span>
                </span>
                <Icon name="chevronRight" size={20} className="text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
