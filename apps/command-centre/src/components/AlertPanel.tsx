import type { DisasterEventRecord, IncidentSummaryRecord } from '@trinetra/api-client';
import { EmptyState, SeverityBadge } from '@trinetra/shared-ui';

export interface AlertPanelProps {
  incidents: IncidentSummaryRecord[];
  events: DisasterEventRecord[];
}

export function AlertPanel({ incidents, events }: AlertPanelProps) {
  const criticalIncidents = incidents.filter(
    (i) => i.severity === 'critical' || i.severity === 'high',
  );
  const activeEvents = events.filter((e) => e.status === 'active');

  const hasAlerts = criticalIncidents.length > 0 || activeEvents.length > 0;

  return (
    <section aria-label="Operational Alerts" className="rounded border border-slate-800 bg-slate-900 p-3">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
          System & Situation Alerts
        </h2>
        <span className="text-[11px] text-slate-500">Backend-derived only</span>
      </div>

      {!hasAlerts ? (
        <EmptyState
          title="No active alerts"
          description="No active disaster events or high/critical incidents are currently flagged."
        />
      ) : (
        <ul className="space-y-2 text-xs">
          {activeEvents.map((ev) => (
            <li
              key={`ev-${ev.id}`}
              className="flex items-center justify-between rounded border border-amber-500/40 bg-amber-950/30 px-2.5 py-2"
            >
              <span className="font-medium text-amber-100">Active Event: {ev.title}</span>
              <SeverityBadge severity="high" />
            </li>
          ))}
          {criticalIncidents.map((inc) => (
            <li
              key={`inc-${inc.id}`}
              className="flex items-center justify-between rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-2"
            >
              <span className="truncate font-medium text-rose-100">{inc.title}</span>
              <SeverityBadge severity={inc.severity} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
