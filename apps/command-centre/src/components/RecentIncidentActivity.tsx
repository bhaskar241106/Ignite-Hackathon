import { FileText, List } from 'lucide-react';
import type { IncidentSummaryRecord } from '@trinetra/api-client';
import { ErrorState, LoadingState, SeverityBadge, StatusBadge } from '@trinetra/shared-ui';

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
    <section
      aria-label="Recent Incident Activity"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <List className="h-4 w-4 text-[#1769E0]" />
          <span>Recent Incident Activity</span>
        </h2>
        <span className="rounded-md border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[11px] font-medium text-[#64748B]">
          Read-only summary (P05 full workflow)
        </span>
      </div>

      {loading && <LoadingState message="Loading recent incidents..." />}
      {error && <ErrorState title="Failed to load incidents" message={error} onRetry={onRetry} />}
      {!loading && !error && incidents.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-4 py-8 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-lg border border-[#DFE7F0] bg-white text-[#64748B]">
            <FileText className="h-5 w-5" />
          </div>
          <p className="text-[13px] font-semibold text-[#17243A]">No incidents recorded</p>
          <p className="mt-1 text-[12px] text-[#64748B]">
            No disaster incidents have been reported in the database yet.
          </p>
        </div>
      )}

      {!loading && !error && incidents.length > 0 && (
        <ul className="divide-y divide-slate-200 text-xs">
          {incidents.map((inc) => (
            <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{inc.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">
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
