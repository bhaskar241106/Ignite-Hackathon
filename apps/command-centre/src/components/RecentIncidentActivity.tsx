import type { IncidentSummaryRecord } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, SeverityBadge, StatusBadge } from '@trinetra/shared-ui';

export interface RecentIncidentActivityProps {
  incidents: IncidentSummaryRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function RecentIncidentActivity({
  incidents,
  loading,
  error,
  onRetry,
}: RecentIncidentActivityProps) {
  return (
    <section aria-label="Recent Incident Activity" className="rounded border border-slate-800 bg-slate-900 p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
          Recent Incident Activity
        </h2>
        <span className="text-[11px] text-slate-500">Read-only summary (P05 full workflow)</span>
      </div>

      {loading && <LoadingState message="Loading recent incidents..." />}
      {error && <ErrorState title="Failed to load incidents" message={error} onRetry={onRetry} />}
      {!loading && !error && incidents.length === 0 && (
        <EmptyState
          title="No incidents recorded"
          description="No disaster incidents have been reported in the database yet."
        />
      )}

      {!loading && !error && incidents.length > 0 && (
        <ul className="divide-y divide-slate-800/80 text-xs">
          {incidents.map((inc) => (
            <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-100">{inc.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {inc.incident_categories?.display_name ?? 'Uncategorized'} •{' '}
                  {inc.districts?.name ?? 'Location pending'} •{' '}
                  {new Date(inc.reported_at).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <SeverityBadge severity={inc.severity} />
                <StatusBadge status={inc.current_status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
