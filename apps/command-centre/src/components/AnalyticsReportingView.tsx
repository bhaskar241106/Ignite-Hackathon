import { useCallback, useEffect, useState } from 'react';
import type { AnalyticsReportData, TrinetraApiClient } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState } from '@trinetra/shared-ui';

export function buildAnalyticsCsv(report: AnalyticsReportData): string {
  const rows: string[] = [
    'TRINETRA Situation Report',
    `Generated At,${report.generatedAt}`,
    `Date From,${report.dateFrom ?? 'All'}`,
    `Date To,${report.dateTo ?? 'All'}`,
    `Total Incidents,${report.totalIncidents}`,
    `Total Disaster Events,${report.totalEvents}`,
    `Total Evidence Records,${report.totalEvidence}`,
    '',
    'Dimension,Label,Count',
  ];

  const pushGroup = (dim: string, list: Array<{ label: string; count: number }>) => {
    for (const item of list) {
      rows.push(`${dim},"${item.label.replace(/"/g, '""')}",${item.count}`);
    }
  };

  pushGroup('Category', report.byCategory);
  pushGroup('District', report.byDistrict);
  pushGroup('Status', report.byStatus);
  pushGroup('Severity', report.bySeverity);
  pushGroup('Verification', report.byVerification);
  return rows.join('\n');
}

export function AnalyticsReportingView({ apiClient }: { apiClient: TrinetraApiClient | null }) {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [report, setReport] = useState<AnalyticsReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    const res = await apiClient.getAnalyticsReport({
      ...(dateFrom ? { dateFrom: `${dateFrom}T00:00:00Z` } : {}),
      ...(dateTo ? { dateTo: `${dateTo}T23:59:59Z` } : {}),
    });
    if (res.ok) {
      setReport(res.data);
    } else {
      setError(res.error.message);
    }
    setLoading(false);
  }, [apiClient, dateFrom, dateTo]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildAnalyticsCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trinetra-situation-report-${report.generatedAt.slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-slate-400">
            From:
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="ml-1.5 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            />
          </label>
          <label className="text-slate-400">
            To:
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="ml-1.5 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-100"
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!report}
            onClick={handleExportCsv}
            className="rounded border border-sky-500/40 bg-sky-950/60 px-3 py-1.5 font-medium text-sky-200 hover:bg-sky-900/60 disabled:opacity-40"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800"
          >
            Print Report
          </button>
        </div>
      </div>

      {loading && <LoadingState message="Computing analytics from Supabase..." />}
      {error && <ErrorState message={error} onRetry={() => void loadReport()} />}

      {!loading && !error && report && (
        <>
          <div className="flex flex-wrap items-center justify-between rounded border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400">
            <span>
              Data Period: {dateFrom || 'Inception'} to {dateTo || 'Present'}
            </span>
            <span>Generated: {new Date(report.generatedAt).toLocaleString()}</span>
          </div>

          {report.totalIncidents === 0 && report.totalEvents === 0 && report.totalEvidence === 0 ? (
            <EmptyState
              title="No operational records in selected range"
              description="Insufficient database records to render distribution charts for this date range."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[
                { title: 'Incidents by Category', items: report.byCategory },
                { title: 'Incidents by District', items: report.byDistrict },
                { title: 'Incidents by Status', items: report.byStatus },
                { title: 'Incidents by Severity', items: report.bySeverity },
                { title: 'Verification Summary', items: report.byVerification },
              ].map((group) => (
                <section
                  key={group.title}
                  className="rounded border border-slate-800 bg-slate-900 p-3 text-xs"
                >
                  <h3 className="font-semibold text-slate-200">{group.title}</h3>
                  <ul className="mt-2 space-y-1.5">
                    {group.items.map((row) => (
                      <li key={row.label} className="flex items-center justify-between">
                        <span className="text-slate-300">{row.label}</span>
                        <span className="font-mono font-semibold text-sky-300">{row.count}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
