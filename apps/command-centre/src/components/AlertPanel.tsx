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
      className="rounded-lg border border-black/15 bg-white p-4 shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display flex items-center gap-2 text-[15px] font-bold text-[#111111]">
          <Bell className="h-4 w-4 text-[#FA500F]" />
          <span>System &amp; Situation Alerts</span>
        </h2>
        <span className="font-mono text-[10px] text-[#514F4B] uppercase">Backend-derived only</span>
      </div>

      {!hasAlerts ? (
        <div className="flex items-start gap-2.5 rounded-md border border-[#1C4E36]/25 bg-[#E3EFE8] p-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1C4E36]" />
          <div>
            <p className="text-[13px] font-semibold text-[#111111]">No active alerts</p>
            <p className="mt-0.5 text-[12px] text-[#1C4E36]">
              No active disaster events or high/critical incidents are currently flagged.
            </p>
          </div>
        </div>
      ) : (
        <ul className="space-y-2 text-xs">
          {activeEvents.map((ev) => (
            <li
              key={`ev-${ev.id}`}
              className="flex items-center justify-between rounded-md border border-[#FFAF00]/60 bg-[#FFE47A]/35 px-2.5 py-2"
            >
              <span className="font-semibold text-[#3B2B00]">Active Event: {ev.title}</span>
              <SeverityBadge severity="high" />
            </li>
          ))}
          {criticalIncidents.map((inc) => (
            <li
              key={`inc-${inc.id}`}
              className="flex items-center justify-between rounded-md border border-[#FA500F]/45 bg-[#FFF0E6] px-2.5 py-2"
            >
              <span className="truncate font-semibold text-[#7A180E]">{inc.title}</span>
              <SeverityBadge severity={inc.severity} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
