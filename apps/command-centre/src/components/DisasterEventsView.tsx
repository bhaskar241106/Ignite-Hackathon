import { useEffect, useState } from 'react';
import type { DisasterEventRecord, IncidentDetailRecord, TrinetraApiClient } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, SeverityBadge, StatusBadge } from '@trinetra/shared-ui';

export interface DisasterEventsViewProps {
  apiClient: TrinetraApiClient | null;
  onOpenIncident?: (incidentId: string) => void;
}

export function DisasterEventsView({ apiClient, onOpenIncident }: DisasterEventsViewProps) {
  const [events, setEvents] = useState<DisasterEventRecord[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<DisasterEventRecord | null>(null);
  const [linkedIncidents, setLinkedIncidents] = useState<IncidentDetailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!apiClient) return;
    setLoading(true);
    void apiClient.listDisasterEvents({ limit: 50 }).then((res) => {
      if (res.ok) {
        setEvents(res.data);
      } else {
        setError(res.error.message);
      }
      setLoading(false);
    });
  }, [apiClient]);

  useEffect(() => {
    if (!apiClient || !selectedEvent) {
      setLinkedIncidents([]);
      return;
    }
    void apiClient
      .listIncidentsFiltered({ disasterEventId: selectedEvent.id, limit: 50 })
      .then((res) => {
        if (res.ok) setLinkedIncidents(res.data.items);
      });
  }, [apiClient, selectedEvent]);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="rounded border border-slate-800 bg-slate-900 p-3 xl:col-span-2">
        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-300 uppercase">
          Disaster Events
        </h2>
        {loading && <LoadingState message="Loading disaster events..." />}
        {error && <ErrorState message={error} />}
        {!loading && !error && events.length === 0 && (
          <EmptyState
            title="No disaster events"
            description="No disaster events have been recorded in the database yet."
          />
        )}
        {!loading && !error && events.length > 0 && (
          <div className="space-y-2 text-xs">
            {events.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => setSelectedEvent(ev)}
                className={`flex w-full items-center justify-between rounded border p-3 text-left ${
                  selectedEvent?.id === ev.id
                    ? 'border-sky-500/50 bg-sky-950/30'
                    : 'border-slate-800 bg-slate-950/60 hover:bg-slate-800/50'
                }`}
              >
                <div>
                  <p className="font-semibold text-slate-100">{ev.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Hazard: {ev.hazard_type} • Started {new Date(ev.started_at).toLocaleDateString()}
                  </p>
                </div>
                <StatusBadge status={ev.status} />
              </button>
            ))}
          </div>
        )}
      </div>

      <aside className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <h3 className="font-semibold tracking-wider text-slate-300 uppercase">Event Details</h3>
        {!selectedEvent ? (
          <div className="mt-3">
            <EmptyState
              title="No event selected"
              description="Select a disaster event to inspect its timeline and linked incidents."
            />
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-100">{selectedEvent.title}</h4>
              <p className="mt-1 text-[11px] text-slate-400">
                Hazard: {selectedEvent.hazard_type} • Status: {selectedEvent.status}
              </p>
            </div>
            <div className="border-t border-slate-800 pt-2">
              <h5 className="font-semibold text-slate-300">
                Linked Incidents ({linkedIncidents.length})
              </h5>
              {linkedIncidents.length === 0 ? (
                <p className="mt-1 text-[11px] text-slate-500">No incidents linked to this event.</p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {linkedIncidents.map((inc) => (
                    <li key={inc.id}>
                      <button
                        type="button"
                        onClick={() => onOpenIncident?.(inc.id)}
                        className="flex w-full items-center justify-between rounded border border-slate-800 bg-slate-950 px-2 py-1.5 text-left hover:bg-slate-800"
                      >
                        <span className="truncate text-slate-200">{inc.title}</span>
                        <SeverityBadge severity={inc.severity} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
