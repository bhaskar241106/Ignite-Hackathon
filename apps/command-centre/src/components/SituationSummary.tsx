import { AlertTriangle, Calendar, Database, FileText, Hourglass, Layers } from 'lucide-react';
import type { OverviewSituationCounts } from '@trinetra/api-client';
import { ErrorState, LoadingState } from '@trinetra/shared-ui';

export interface SituationSummaryProps {
  counts: OverviewSituationCounts | null;
  districtsCount: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function SituationSummary({
  counts,
  districtsCount,
  loading,
  error,
  onRetry,
}: SituationSummaryProps) {
  if (loading) return <LoadingState message="Loading statewide situation summary..." />;
  if (error) return <ErrorState title="Situation summary unavailable" message={error} onRetry={onRetry} />;

  const cards = [
    {
      label: 'Active Disaster Events',
      value: counts ? String(counts.activeDisasterEvents) : 'Unavailable',
      icon: Calendar,
      accentBorder: 'border-l-[#FFD02F]',
      iconBg: 'bg-[#FFE47A]/55 text-[#3B2B00]',
    },
    {
      label: 'Reported Incidents',
      value: counts ? String(counts.reportedIncidents) : 'Unavailable',
      icon: FileText,
      accentBorder: 'border-l-[#1C4E36]',
      iconBg: 'bg-[#E3EFE8] text-[#1C4E36]',
    },
    {
      label: 'Awaiting Verification',
      value: counts ? String(counts.awaitingVerification) : 'Unavailable',
      icon: Hourglass,
      accentBorder: 'border-l-[#FFAF00]',
      iconBg: 'bg-[#FFE47A]/40 text-[#6E4500]',
    },
    {
      label: 'Critical Priority',
      value: counts ? String(counts.criticalIncidents) : 'Unavailable',
      icon: AlertTriangle,
      accentBorder: 'border-l-[#FA500F]',
      iconBg: 'bg-[#FFF0E6] text-[#9E2400]',
    },
    {
      label: 'AP Districts Loaded',
      value: String(districtsCount),
      icon: Layers,
      accentBorder: 'border-l-[#111111]',
      iconBg: 'bg-[#F2EBD9] text-[#111111]',
    },
    {
      label: 'Evidence & Field Reports',
      value: counts ? String(counts.evidenceRecords) : 'Unavailable',
      icon: Database,
      accentBorder: 'border-l-[#FF8205]',
      iconBg: 'bg-[#FFEFE0] text-[#7A3500]',
    },
  ];

  return (
    <section
      aria-label="Statewide Situation Summary"
      className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"
    >
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className={`flex items-center gap-3 rounded-lg border border-black/15 border-l-4 ${c.accentBorder} bg-white px-3.5 py-3 shadow-[0_2px_6px_rgba(17,17,17,0.04)] transition hover:-translate-y-0.5 hover:shadow-[3px_3px_0_#111111]`}
          >
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-black/10 ${c.iconBg}`}>
              <Icon className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] leading-tight font-medium tracking-wide text-[#514F4B] uppercase">
                {c.label}
              </p>
              <p className="font-display mt-1 text-[24px] leading-none font-bold tracking-tight text-[#111111] tabular-nums">
                {c.value}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
