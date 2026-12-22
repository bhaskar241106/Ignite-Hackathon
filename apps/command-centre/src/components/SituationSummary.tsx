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
    { label: 'Active Disaster Events', value: counts ? String(counts.activeDisasterEvents) : 'Unavailable' },
    { label: 'Reported Incidents', value: counts ? String(counts.reportedIncidents) : 'Unavailable' },
    { label: 'Awaiting Verification', value: counts ? String(counts.awaitingVerification) : 'Unavailable' },
    { label: 'Critical Priority', value: counts ? String(counts.criticalIncidents) : 'Unavailable' },
    { label: 'AP Districts Loaded', value: String(districtsCount) },
    { label: 'Evidence & Field Reports', value: counts ? String(counts.evidenceRecords) : 'Unavailable' },
  ];

  return (
    <section aria-label="Statewide Situation Summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {cards.map((c) => (
        <div
          key={c.label}
          className="rounded border border-slate-800 bg-slate-900/80 px-3 py-2.5"
        >
          <p className="text-[11px] text-slate-400">{c.label}</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-100">{c.value}</p>
        </div>
      ))}
    </section>
  );
}
