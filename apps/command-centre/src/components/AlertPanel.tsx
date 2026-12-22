import { Bell, CheckCircle2 } from 'lucide-react';
import type { DisasterEventRecord, IncidentSummaryRecord } from '@trinetra/api-client';
import { SeverityBadge } from '@trinetra/shared-ui';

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
    <section
      aria-label="Operational Alerts"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <Bell className="h-4 w-4 text-[#1769E0]" />
          <span>System & Situation Alerts</span>
        </h2>
        <span className="text-[12px] text-[#64748B]">Backend-derived only</span>
      </div>

      {!hasAlerts ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#BCE8D4] bg-[#EAF7F1] p-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#159B68]" />
          <div>
            <p className="text-[13px] font-semibold text-[#17243A]">No active alerts</p>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              No active disaster events or high/critical incidents are currently flagged.
            </p>
          </div>
        </div>
      ) : (
        <ul className="space-y-2 text-xs">
          {activeEvents.map((ev) => (
            <li
              key={`ev-${ev.id}`}
              className="flex items-center justify-between rounded border border-amber-500/40 bg-amber-50 px-2.5 py-2"
            >
              <span className="font-medium text-amber-100">Active Event: {ev.title}</span>
              <SeverityBadge severity="high" />
            </li>
          ))}
          {criticalIncidents.map((inc) => (
            <li
              key={`inc-${inc.id}`}
              className="flex items-center justify-between rounded border border-rose-500/40 bg-rose-50 px-2.5 py-2"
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
