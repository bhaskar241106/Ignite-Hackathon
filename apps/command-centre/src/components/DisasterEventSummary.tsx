import { Calendar, Info } from 'lucide-react';
import type { DisasterEventRecord } from '@trinetra/api-client';
import { ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';

export interface DisasterEventSummaryProps {
  events: DisasterEventRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function DisasterEventSummary({
  events,
  loading,
  error,
  onRetry,
}: DisasterEventSummaryProps) {
  return (
    <section
      aria-label="Disaster Event Summary"
      className="rounded-lg border border-black/15 bg-white p-4 shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display flex items-center gap-2 text-[15px] font-bold text-[#111111]">
          <Calendar className="h-4 w-4 text-[#FA500F]" />
          <span>Disaster Events</span>
        </h2>
        <span className="font-mono text-[11px] text-[#514F4B]">{events.length} recorded</span>
      </div>

      {loading && <LoadingState message="Loading disaster events..." />}
      {error && <ErrorState title="Failed to load disaster events" message={error} onRetry={onRetry} />}
      {!loading && !error && events.length === 0 && (
        <div className="flex items-start gap-2.5 rounded-md border border-black/15 bg-[#F2EBD9] p-3">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FA500F]" />
          <div>
            <p className="text-[13px] font-semibold text-[#111111]">No disaster events recorded</p>
            <p className="mt-0.5 text-[12px] text-[#514F4B]">
              No active or historical disaster events exist in the database yet.
            </p>
          </div>
        </div>
      )}

      {!loading && !error && events.length > 0 && (
        <ul className="space-y-2 text-xs">
          {events.map((ev) => (
            <li
              key={ev.id}
              className="flex items-center justify-between rounded border border-slate-200 bg-slate-50 px-2.5 py-2"
            >
              <div>
                <p className="font-medium text-slate-900">{ev.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  {ev.hazard_type} • Started {new Date(ev.started_at).toLocaleDateString()}
                </p>
              </div>
              <StatusBadge status={ev.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
