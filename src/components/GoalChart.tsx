import { weekLabels } from "@/lib/data";

const ACCENT = "#0b57d0";
export const VALUE_ACCENT = "#7b3fb0";
const GRID = "#dde3ea";
const AXIS = "#747775";
const LABEL = "#444746";

// 8-week trend for one goal or value, with labeled axes. Dashed lines mark
// the weeks the team discussed a training, each labeled with its topic.
export function GoalChart({
  values,
  title,
  markers = [],
  color = ACCENT,
}: {
  values: number[];
  title: string;
  markers?: { topic: string; week: number }[];
  color?: string;
}) {
  if (values.length === 0)
    return <p className="py-6 text-base text-muted">No ratings yet. Members rate this in their next weekly survey.</p>;
  // Oldest first, so the numbers on the dashed lines read left to right.
  const marks = [...markers].sort((a, b) => a.week - b.week);
  const n = weekLabels.length;
  const W = 520;
  const H = 186;
  const L = 50; // left edge of the plot, after the axis title and numbers
  const x = (i: number) => L + i * ((W - L - 14) / (n - 1));
  const y = (v: number) => 136 - (v - 1) * 26;
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${x(0)},${y(1)} ${pts} ${x(values.length - 1)},${y(1)}`;
  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-label={`${title}: weekly average went from ${values[0].toFixed(1)} to ${values[values.length - 1].toFixed(1)} out of 5 over the last ${values.length} weeks${
          marks.length ? `. Team discussions: ${marks.map((m) => `${m.topic} (${weekLabels[m.week]})`).join(", ")}` : ""
        }`}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
      >
        {/* Axis titles: what the numbers are, and what runs along the bottom. */}
        <text x="12" y={y(3)} fontSize="12" fill={LABEL} textAnchor="middle" transform={`rotate(-90 12 ${y(3)})`}>
          Team&apos;s average rating
        </text>
        <text x={(L + W - 14) / 2} y={H - 4} fontSize="12" fill={LABEL} textAnchor="middle">
          Week
        </text>
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1={L} y1={y(v)} x2={W - 14} y2={y(v)} stroke={v === 1 ? AXIS : GRID} />
            <text x={L - 12} y={y(v) + 5} fontSize="13" fill={LABEL} textAnchor="middle">
              {v}
            </text>
          </g>
        ))}
        {/* Numbered so the caption below can say which discussion each one is. */}
        {marks.map((m, k) => {
          const mx = x(m.week);
          return (
            <g key={m.topic}>
              <line x1={mx} y1="22" x2={mx} y2={y(1)} stroke={LABEL} strokeDasharray="3 3" />
              <circle cx={mx} cy="12" r="9" fill="#fff" stroke={LABEL} />
              <text x={mx} y="16" fontSize="11" fontWeight="600" fill={LABEL} textAnchor="middle">
                {k + 1}
              </text>
              <title>{`Team discussion: ${m.topic}`}</title>
            </g>
          );
        })}
        <polygon points={area} fill={color} opacity="0.1" />
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" />
        {values.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke={color} strokeWidth="2">
            <title>{`${weekLabels[i]}: ${v.toFixed(1)}`}</title>
          </circle>
        ))}
        {weekLabels.map((l, i) =>
          i === 0 || i === 2 || i === 4 || i === n - 1 ? (
            <text key={l} x={x(i)} y={y(1) + 20} fontSize="13" fill={LABEL} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {l}
            </text>
          ) : null,
        )}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span>Ratings are from the weekly survey: 1 is low, 5 is high.</span>
        {marks.length > 0 && (
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="h-3 w-0 border-l border-dashed border-muted" />
            Dashed lines: weeks your team discussed a training
          </span>
        )}
      </figcaption>
      {marks.length > 0 && (
        <ol className="mt-1 flex flex-col gap-0.5 text-sm text-muted" aria-label="Team discussions">
          {marks.map((m, k) => (
            <li key={m.topic} className="flex items-center gap-2">
              <span aria-hidden="true" className="flex h-5 w-5 flex-none items-center justify-center rounded-full border border-muted text-xs font-semibold">
                {k + 1}
              </span>
              <span>
                {m.topic} <span className="whitespace-nowrap">({weekLabels[m.week]})</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </figure>
  );
}

export function Sparkline({ values, color = ACCENT }: { values: number[]; color?: string }) {
  if (values.length < 2) return <span className="w-28 flex-none" aria-hidden="true" />;
  const w = 112;
  const h = 32;
  const pts = values.map((v, i) => [i * (w / (values.length - 1)), h - 2 - ((v - 1) / 4) * (h - 4)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(" ");
  return (
    <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="hidden flex-none sm:block">
      <path d={`${d} L${w} ${h} L0 ${h} Z`} fill={color} opacity="0.12" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" />
    </svg>
  );
}

export function weekIndex(iso: string) {
  const start = new Date("2026-09-28T00:00:00").getTime();
  const d = new Date(iso + "T12:00:00").getTime();
  const w = Math.floor((d - start) / (7 * 86400000));
  return w >= 0 && w < weekLabels.length ? w : -1;
}
