import { weekLabels } from "@/lib/data";

const ACCENT = "#0b57d0";
export const VALUE_ACCENT = "#7b3fb0";
const GRID = "#dde3ea";
const AXIS = "#747775";
const LABEL = "#444746";

// 8-week trend for one goal or value. Dashed lines mark team discussions.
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
  const n = weekLabels.length;
  const W = 520;
  const x = (i: number) => 30 + i * ((W - 44) / (n - 1));
  const y = (v: number) => 120 - (v - 1) * 26;
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${x(0)},${y(1)} ${pts} ${x(values.length - 1)},${y(1)}`;
  return (
    <figure className="m-0">
      <svg
        role="img"
        aria-label={`${title}: weekly average went from ${values[0].toFixed(1)} to ${values[values.length - 1].toFixed(1)} out of 5 over the last ${values.length} weeks`}
        viewBox={`0 0 ${W} 156`}
        className="h-auto w-full"
      >
        {[1, 2, 3, 4, 5].map((v) => (
          <g key={v}>
            <line x1="30" y1={y(v)} x2={W - 14} y2={y(v)} stroke={v === 1 ? AXIS : GRID} />
            <text x="14" y={y(v) + 5} fontSize="13" fill={LABEL} textAnchor="middle">
              {v}
            </text>
          </g>
        ))}
        {markers.map((m) => (
          <line key={m.topic} x1={x(m.week)} y1="12" x2={x(m.week)} y2={y(1)} stroke={LABEL} strokeDasharray="3 3">
            <title>{`Discussion: ${m.topic}`}</title>
          </line>
        ))}
        <polygon points={area} fill={color} opacity="0.1" />
        <polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" />
        {values.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#fff" stroke={color} strokeWidth="2">
            <title>{`${weekLabels[i]}: ${v.toFixed(1)}`}</title>
          </circle>
        ))}
        {weekLabels.map((l, i) =>
          i === 0 || i === 2 || i === 4 || i === n - 1 ? (
            <text key={l} x={x(i)} y="146" fontSize="13" fill={LABEL} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
              {l}
            </text>
          ) : null,
        )}
      </svg>
      {markers.length > 0 && (
        <figcaption className="mt-1 flex items-center gap-2 text-sm text-muted">
          <span aria-hidden="true" className="h-3 w-0 border-l border-dashed border-muted" />
          Dashed lines mark team discussions
        </figcaption>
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
