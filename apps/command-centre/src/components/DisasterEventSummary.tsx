import type { DisasterEventRecord } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';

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
    <section aria-label="Disaster Event Summary" className="rounded border border-slate-800 bg-slate-900 p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
          Disaster Events
        </h2>
        <span className="text-[11px] text-slate-500">{events.length} recorded</span>
      </div>

      {loading && <LoadingState message="Loading disaster events..." />}
      {error && <ErrorState title="Failed to load disaster events" message={error} onRetry={onRetry} />}
      {!loading && !error && events.length === 0 && (
        <EmptyState
          title="No disaster events recorded"
          description="No active or historical disaster events exist in the database yet."
        />
      )}

      {!loading && !error && events.length > 0 && (
        <ul className="space-y-2 text-xs">
          {events.map((ev) => (
            <li
              key={ev.id}
              className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-2.5 py-2"
            >
              <div>
                <p className="font-medium text-slate-100">{ev.title}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">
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
