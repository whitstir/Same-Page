// Shown while an AI step runs: a spinner, what's happening, and how long it
// usually takes, so a pause doesn't look like the app froze.
export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="flex-none motion-safe:animate-spin">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function AiWait({ label, seconds, className = "" }: { label: string; seconds: number; className?: string }) {
  return (
    <p role="status" className={`flex items-start gap-2.5 text-sm text-muted ${className}`}>
      <span className="mt-px text-brand">
        <Spinner />
      </span>
      <span>
        <span className="font-medium text-ink">{label}</span> Usually takes about {seconds} seconds.
      </span>
    </p>
  );
}
