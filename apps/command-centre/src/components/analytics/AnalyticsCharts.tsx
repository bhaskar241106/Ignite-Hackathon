import { useMemo } from 'react';
import { EmptyState } from '@trinetra/shared-ui';

export interface ChartDatum {
  label: string;
  count: number;
  color?: string;
}

const PALETTE = ['#1769E0', '#159B68', '#E9A23B', '#DC4545', '#6D4AFF', '#0EA5E9', '#64748B'];

export function DonutChartCard({
  title,
  centerLabel,
  data,
  onSelectLabel,
}: {
  title: string;
  centerLabel: string;
  data: ChartDatum[];
  onSelectLabel?: (label: string) => void;
}) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const segments = data.map((d, idx) => {
    const pct = total > 0 ? d.count / total : 0;
    const strokeDasharray = `${pct * circumference} ${circumference}`;
    const strokeDashoffset = -cumulative * circumference;
    cumulative += pct;
    return {
      ...d,
      pct,
      color: d.color ?? PALETTE[idx % PALETTE.length]!,
      strokeDasharray,
      strokeDashoffset,
    };
  });

  return (
    <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
      <h3 className="mb-3 text-[15px] font-semibold text-[#17243A]">{title}</h3>
      {total === 0 ? (
        <EmptyState
          title="No records"
          description="No matching records for the selected filters."
        />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="transparent"
                stroke="#EEF2F7"
                strokeWidth="18"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.label}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="transparent"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={seg.strokeDasharray}
                  strokeDashoffset={seg.strokeDashoffset}
                  className={onSelectLabel ? 'cursor-pointer hover:opacity-85' : ''}
                  onClick={() => onSelectLabel?.(seg.label)}
                />
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[20px] leading-none font-bold text-[#17243A] tabular-nums">
                {total}
              </span>
              <span className="mt-0.5 text-[10px] font-medium text-[#64748B]">{centerLabel}</span>
            </div>
          </div>

          <ul className="w-full min-w-0 flex-1 space-y-1.5 text-xs">
            {segments.map((seg) => (
              <li key={seg.label}>
                <button
                  type="button"
                  onClick={() => onSelectLabel?.(seg.label)}
                  className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-0.5 text-left hover:bg-[#F5F8FC]"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate font-medium text-[#17243A]">{seg.label}</span>
                  </span>
                  <span className="shrink-0 font-semibold text-[#64748B] tabular-nums">
                    {(seg.pct * 100).toFixed(1)}% ({seg.count})
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function HorizontalBarChartCard({
  title,
  data,
  showAll,
  onToggleShowAll,
  onSelectDistrict,
}: {
  title: string;
  data: ChartDatum[];
  showAll: boolean;
  onToggleShowAll: () => void;
  onSelectDistrict?: (districtName: string) => void;
}) {
  const visible = showAll ? data : data.slice(0, 10);
  const maxVal = Math.max(1, ...visible.map((d) => d.count));

  return (
    <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#17243A]">{title}</h3>
        {data.length > 10 && (
          <button
            type="button"
            onClick={onToggleShowAll}
            className="text-[11px] font-semibold text-[#1769E0] hover:underline"
          >
            {showAll ? 'Top 10' : `Show All (${data.length})`}
          </button>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No district data" description="No district-level incident records found." />
      ) : (
        <ul className="space-y-2 text-xs">
          {visible.map((row) => {
            const widthPct = Math.max(4, Math.round((row.count / maxVal) * 100));
            return (
              <li key={row.label}>
                <button
                  type="button"
                  onClick={() => onSelectDistrict?.(row.label)}
                  className="grid w-full grid-cols-[110px_1fr_36px] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-[#F5F8FC]"
                >
                  <span className="truncate font-medium text-[#17243A]">{row.label}</span>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#EEF2F7]">
                    <div
                      className="h-full rounded-full bg-[#1769E0]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="text-right font-semibold text-[#17243A] tabular-nums">
                    {row.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function SeverityBarChartCard({ data }: { data: ChartDatum[] }) {
  const order = ['critical', 'high', 'moderate', 'low'];
  const colors: Record<string, string> = {
    critical: '#DC4545',
    high: '#E9A23B',
    moderate: '#F59E0B',
    low: '#159B68',
  };
  const ordered = order.map((sev) => ({
    label: sev.charAt(0).toUpperCase() + sev.slice(1),
    count: data.find((d) => d.label.toLowerCase() === sev)?.count ?? 0,
    color: colors[sev]!,
  }));
  const maxVal = Math.max(1, ...ordered.map((d) => d.count));

  return (
    <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
      <h3 className="mb-3 text-[15px] font-semibold text-[#17243A]">Incidents by Severity</h3>
      <div className="grid h-44 grid-cols-4 items-end gap-3 pt-4">
        {ordered.map((item) => {
          const heightPct = item.count === 0 ? 4 : Math.max(10, Math.round((item.count / maxVal) * 100));
          return (
            <div key={item.label} className="flex h-full flex-col items-center justify-end gap-1.5">
              <span className="text-xs font-bold text-[#17243A] tabular-nums">{item.count}</span>
              <div
                className="w-full max-w-[56px] rounded-t-lg transition-all"
                style={{ height: `${heightPct}%`, backgroundColor: item.color }}
              />
              <span className="text-[11px] font-medium text-[#64748B]">{item.label}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function HistoricalTrendChart({
  points,
  interval,
  onChangeInterval,
}: {
  points: Array<{ date: string; count: number }>;
  interval: 'daily' | 'weekly' | 'monthly' | 'yearly';
  onChangeInterval: (val: 'daily' | 'weekly' | 'monthly' | 'yearly') => void;
}) {
  const aggregated = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of points) {
      let key = p.date;
      if (interval === 'monthly') key = p.date.slice(0, 7);
      else if (interval === 'yearly') key = p.date.slice(0, 4);
      else if (interval === 'weekly') {
        const dt = new Date(`${p.date}T00:00:00Z`);
        const day = dt.getUTCDay();
        const diff = dt.getUTCDate() - day;
        const weekStart = new Date(dt.setUTCDate(diff));
        key = weekStart.toISOString().slice(0, 10);
      }
      map.set(key, (map.get(key) ?? 0) + p.count);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [interval, points]);

  const maxCount = Math.max(1, ...aggregated.map((d) => d.count));
  const width = 760;
  const height = 180;
  const padX = 24;
  const padY = 16;

  const coords = aggregated.map((pt, idx) => {
    const x =
      aggregated.length <= 1
        ? width / 2
        : padX + (idx / (aggregated.length - 1)) * (width - padX * 2);
    const y = height - padY - (pt.count / maxCount) * (height - padY * 2);
    return { ...pt, x, y };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <section
      aria-label="Historical Incident Trend"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-[#17243A]">Historical Incident Trend</h3>
        <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5 text-[11px]">
          {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => onChangeInterval(opt)}
              className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                interval === opt ? 'bg-[#1769E0] text-white' : 'text-[#64748B] hover:text-[#17243A]'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {aggregated.length === 0 ? (
        <EmptyState
          title="No trend data in selected range"
          description="Historical incident trend points will appear here when incidents exist in the reporting period."
        />
      ) : (
        <div className="overflow-x-auto">
          <svg viewBox={`0 0 ${width} ${height}`} className="h-44 w-full min-w-[460px]">
            <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#DFE7F0" />
            {coords.length > 1 && (
              <polyline
                fill="none"
                stroke="#1769E0"
                strokeWidth="2.5"
                points={polylinePoints}
              />
            )}
            {coords.map((c) => (
              <g key={c.date}>
                <circle cx={c.x} cy={c.y} r="4" fill="#1769E0" stroke="#FFFFFF" strokeWidth="1.5" />
                <text
                  x={c.x}
                  y={height - 2}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#64748B"
                >
                  {c.date.slice(5)}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
}
