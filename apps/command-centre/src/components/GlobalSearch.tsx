import { useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import type { GlobalSearchResults, TrinetraApiClient } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState } from '@trinetra/shared-ui';

export interface GlobalSearchProps {
  apiClient: TrinetraApiClient | null;
  onNavigateToGeography?: ((unitName: string, level: string) => void) | undefined;
}

export function GlobalSearch({ apiClient, onNavigateToGeography }: GlobalSearchProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GlobalSearchResults | null>(null);

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (!apiClient) {
      setError('Backend API client unavailable');
      setOpen(true);
      return;
    }

    setLoading(true);
    setError(null);
    setOpen(true);
    const res = await apiClient.searchGlobal(trimmed);
    if (res.ok) {
      setResults(res.data);
    } else {
      setError(res.error.message);
      setResults(null);
    }
    setLoading(false);
  };

  const totalResults =
    (results?.adminUnits.length ?? 0) +
    (results?.incidents.length ?? 0) +
    (results?.disasterEvents.length ?? 0);

  return (
    <div className="relative w-64 md:w-80">
      <form onSubmit={runSearch} className="relative flex items-center">
        <label htmlFor="global-command-search" className="sr-only">
          Global search across districts, mandals, villages, incidents, and events
        </label>
        <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#514F4B]" />
        <input
          id="global-command-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search AP districts, incidents, events..."
          className="w-full rounded-md border border-black/20 bg-white py-1.5 pr-8 pl-8.5 text-[13px] text-[#111111] placeholder:text-[#514F4B] focus:border-[#FA500F] focus:bg-white focus:outline-none"
        />
        {open && (
          <button
            type="button"
            aria-label="Close search results"
            onClick={() => setOpen(false)}
            className="absolute right-2 text-slate-600 hover:text-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </form>

      {open && (
        <div
          role="region"
          aria-label="Global search results"
          className="absolute right-0 left-0 z-50 mt-1.5 max-h-80 overflow-y-auto rounded-lg border border-[#111111] bg-white p-2.5 shadow-[4px_4px_0_#111111]"
        >
          {loading && <LoadingState message="Searching TRINETRA records..." />}
          {error && <ErrorState title="Search failed" message={error} />}
          {!loading && !error && results && totalResults === 0 && (
            <EmptyState
              title="No matching records"
              description={`No districts, mandals, villages, incidents, or events matched "${query}".`}
            />
          )}

          {!loading && !error && results && totalResults > 0 && (
            <div className="space-y-2.5 text-xs">
              {results.adminUnits.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-slate-600 uppercase">
                    Geographical Units
                  </p>
                  <ul className="mt-1 space-y-1">
                    {results.adminUnits.map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateToGeography?.(u.name, u.level);
                            setOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-100"
                        >
                          <span className="text-slate-900">{u.name}</span>
                          <span className="text-[10px] text-sky-600 uppercase">{u.level}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {results.incidents.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-slate-600 uppercase">
                    Incidents
                  </p>
                  <ul className="mt-1 space-y-1">
                    {results.incidents.map((inc) => (
                      <li
                        key={inc.id}
                        className="flex items-center justify-between rounded px-2 py-1 text-slate-800"
                      >
                        <span className="truncate">{inc.title}</span>
                        <span className="ml-2 text-[10px] text-slate-600 uppercase">
                          {inc.severity}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {results.disasterEvents.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold tracking-wider text-slate-600 uppercase">
                    Disaster Events
                  </p>
                  <ul className="mt-1 space-y-1">
                    {results.disasterEvents.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-center justify-between rounded px-2 py-1 text-slate-800"
                      >
                        <span className="truncate">{ev.title}</span>
                        <span className="ml-2 text-[10px] text-slate-600 uppercase">
                          {ev.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
