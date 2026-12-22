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
      accentBorder: 'border-l-[#1769E0]',
      iconBg: 'bg-[#EBF3FE] text-[#1769E0]',
    },
    {
      label: 'Reported Incidents',
      value: counts ? String(counts.reportedIncidents) : 'Unavailable',
      icon: FileText,
      accentBorder: 'border-l-[#159B68]',
      iconBg: 'bg-[#EAF7F1] text-[#159B68]',
    },
    {
      label: 'Awaiting Verification',
      value: counts ? String(counts.awaitingVerification) : 'Unavailable',
      icon: Hourglass,
      accentBorder: 'border-l-[#E9A23B]',
      iconBg: 'bg-[#FEF6E8] text-[#E9A23B]',
    },
    {
      label: 'Critical Priority',
      value: counts ? String(counts.criticalIncidents) : 'Unavailable',
      icon: AlertTriangle,
      accentBorder: 'border-l-[#DC4545]',
      iconBg: 'bg-[#FDECEC] text-[#DC4545]',
    },
    {
      label: 'AP Districts Loaded',
      value: String(districtsCount),
      icon: Layers,
      accentBorder: 'border-l-[#1769E0]',
      iconBg: 'bg-[#EBF3FE] text-[#1769E0]',
    },
    {
      label: 'Evidence & Field Reports',
      value: counts ? String(counts.evidenceRecords) : 'Unavailable',
      icon: Database,
      accentBorder: 'border-l-[#159B68]',
      iconBg: 'bg-[#EAF7F1] text-[#159B68]',
    },
  ];

  return (
    <section aria-label="Statewide Situation Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div
            key={c.label}
            className={`flex items-center gap-3 rounded-xl border border-[#DFE7F0] border-l-4 ${c.accentBorder} bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(23,36,58,0.04)]`}
          >
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${c.iconBg}`}>
              <Icon className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <p className="text-[12px] leading-tight font-medium text-[#64748B]">{c.label}</p>
              <p className="mt-1 text-[26px] leading-none font-bold tracking-tight text-[#17243A] tabular-nums">
                {c.value}
              </p>
            </div>
          </div>
        );
      })}
    </section>
  );
}
