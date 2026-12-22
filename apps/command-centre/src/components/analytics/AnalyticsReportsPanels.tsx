import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import type { AnalyticsReportData, IncidentDetailRecord } from '@trinetra/api-client';
import { EmptyState } from '@trinetra/shared-ui';

export interface GeneratedReportRecord {
  id: string;
  name: string;
  type: string;
  period: string;
  generatedAt: string;
  generatedBy: string;
  format: 'CSV' | 'JSON' | 'Print/PDF';
  content: string;
  mimeType: string;
  filename: string;
}

export function ResponsePerformanceCard({
  incidents,
}: {
  incidents: IncidentDetailRecord[];
}) {
  const total = incidents.length;
  const resolved = incidents.filter(
    (i) => i.current_status === 'resolved' || i.current_status === 'closed',
  );
  const pending = incidents.filter(
    (i) => i.current_status !== 'resolved' && i.current_status !== 'closed',
  );
  const openCritical = pending.filter((i) => i.severity === 'critical');

  // Compute average resolution duration only where updated_at > reported_at
  const durationsHours = resolved
    .map((i) => (Date.parse(i.updated_at) - Date.parse(i.reported_at)) / (1000 * 60 * 60))
    .filter((h) => Number.isFinite(h) && h > 0);
  const avgResHours =
    durationsHours.length > 0
      ? durationsHours.reduce((s, v) => s + v, 0) / durationsHours.length
      : null;

  const completionRate = total > 0 ? ((resolved.length / total) * 100).toFixed(1) : null;

  return (
    <section
      aria-label="Response and Resolution Performance"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
        <Clock className="h-4 w-4 text-[#1769E0]" />
        <span>Response & Resolution Performance</span>
      </h3>

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Avg. Acknowledgement</dt>
          <dd
            className="mt-1 text-[14px] font-bold text-[#64748B]"
            title="Requires dedicated acknowledged_at timestamp on incidents"
          >
            Unavailable
          </dd>
        </div>

        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Avg. Resolution Time</dt>
          <dd className="mt-1 text-[16px] font-bold text-[#17243A] tabular-nums">
            {avgResHours !== null ? `${avgResHours.toFixed(1)} hrs` : 'Unavailable'}
          </dd>
        </div>

        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Completion Rate</dt>
          <dd className="mt-1 text-[16px] font-bold text-[#159B68] tabular-nums">
            {completionRate !== null ? `${completionRate}%` : '—'}
          </dd>
        </div>

        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Pending Incidents</dt>
          <dd className="mt-1 text-[18px] font-bold text-[#17243A] tabular-nums">{pending.length}</dd>
        </div>

        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Overdue (&gt;24h open)</dt>
          <dd className="mt-1 text-[18px] font-bold text-[#E9A23B] tabular-nums">
            {
              pending.filter(
                (i) => Date.now() - Date.parse(i.reported_at) > 24 * 60 * 60 * 1000,
              ).length
            }
          </dd>
        </div>

        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="text-[11px] text-[#64748B]">Open Critical</dt>
          <dd className="mt-1 text-[18px] font-bold text-[#DC4545] tabular-nums">
            {openCritical.length}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function AiAnalyticalSummaryCard({
  totalIncidents,
  topDistrict,
  topCategory,
  verificationRatePct,
  resolutionRatePct,
  periodLabel,
}: {
  totalIncidents: number;
  topDistrict: string | null;
  topCategory: string | null;
  verificationRatePct: string | null;
  resolutionRatePct: string | null;
  periodLabel: string;
}) {
  const [summaryLines, setSummaryLines] = useState<string[] | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);

  const handleGenerate = () => {
    const lines: string[] = [
      `${totalIncidents} incident(s) recorded for ${periodLabel}.`,
      topCategory
        ? `Most frequent category: ${topCategory}.`
        : 'No incident categories recorded in this period.',
      topDistrict
        ? `Highest incident concentration district: ${topDistrict}.`
        : 'No district-assigned incidents in this period.',
      resolutionRatePct !== null
        ? `Lifecycle resolution rate: ${resolutionRatePct}% of filtered incidents.`
        : 'Resolution rate unavailable (0 incidents).',
      verificationRatePct !== null
        ? `Evidence verification rate: ${verificationRatePct}% independently verified.`
        : 'No evidence records available for verification rate calculation.',
    ];
    setSummaryLines(lines);
    setGeneratedAt(new Date().toISOString());
  };

  return (
    <section
      aria-label="AI Analytical Summary"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <Sparkles className="h-4 w-4 text-[#1769E0]" />
          <span>Analytical Summary</span>
        </h3>
        <button
          type="button"
          onClick={handleGenerate}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-1 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Generate Summary</span>
        </button>
      </div>

      {!summaryLines ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-5 text-center text-xs text-[#64748B]">
          Click <strong>Generate Summary</strong> to synthesize observations directly from the current filtered metrics.
        </div>
      ) : (
        <div className="space-y-2 rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] p-3 text-xs text-[#17243A]">
          <ul className="list-disc space-y-1 pl-4">
            {summaryLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="border-t border-[#DFE7F0] pt-1.5 text-[10px] text-[#64748B]">
            Generated at {generatedAt ? new Date(generatedAt).toLocaleString() : '—'} from validated aggregates (descriptive observation only, not a forecast).
          </p>
        </div>
      )}
    </section>
  );
}

export function ReportingCentreCard({
  onGenerateReport,
}: {
  onGenerateReport: (reportType: string, format: 'CSV' | 'JSON' | 'Print/PDF') => void;
}) {
  const reportTypes = [
    { id: 'Incident Summary Report', icon: FileText, color: 'text-[#1769E0]' },
    { id: 'District Performance Report', icon: FileSpreadsheet, color: 'text-[#159B68]' },
    { id: 'Evidence Verification Report', icon: CheckCircle2, color: 'text-[#6D4AFF]' },
    { id: 'Historical Analysis Report', icon: Clock, color: 'text-[#E9A23B]' },
    { id: 'Comprehensive State Report', icon: AlertTriangle, color: 'text-[#DC4545]' },
  ];

  const [format, setFormat] = useState<'CSV' | 'JSON' | 'Print/PDF'>('CSV');

  return (
    <section
      aria-label="Reporting Centre"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[#17243A]">Reporting Centre</h3>
          <p className="text-[11px] text-[#64748B]">
            Generate structured analytical reports using current filters.
          </p>
        </div>
        <select
          aria-label="Report output format"
          value={format}
          onChange={(e) => setFormat(e.target.value as 'CSV' | 'JSON' | 'Print/PDF')}
          className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-xs font-medium text-[#17243A]"
        >
          <option value="CSV">CSV / Excel</option>
          <option value="JSON">JSON</option>
          <option value="Print/PDF">Print / PDF</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {reportTypes.map((rt) => {
          const Icon = rt.icon;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => onGenerateReport(rt.id, format)}
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/70 p-3 text-center text-xs font-semibold text-[#17243A] transition-colors hover:border-[#BFDBFE] hover:bg-[#EBF3FE]"
            >
              <Icon className={`h-5 w-5 ${rt.color}`} />
              <span className="leading-snug">{rt.id}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function RecentReportsCard({
  reports,
  onDownload,
}: {
  reports: GeneratedReportRecord[];
  onDownload: (rep: GeneratedReportRecord) => void;
}) {
  return (
    <section
      aria-label="Recent Reports"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="mb-3 text-[15px] font-semibold text-[#17243A]">
        Recent Reports ({reports.length})
      </h3>
      {reports.length === 0 ? (
        <EmptyState
          title="No reports generated yet"
          description="Use Reporting Centre or Export CSV to generate a report in this session."
        />
      ) : (
        <ul className="divide-y divide-[#EEF2F7] text-xs">
          {reports.map((rep) => (
            <li key={rep.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-[#17243A]">{rep.name}</p>
                <p className="truncate text-[10px] text-[#64748B]">
                  {rep.period} • {rep.format} • {new Date(rep.generatedAt).toLocaleTimeString()}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Download ${rep.name}`}
                onClick={() => onDownload(rep)}
                className="shrink-0 rounded-lg p-1.5 text-[#1769E0] hover:bg-[#EBF3FE]"
              >
                {rep.format === 'Print/PDF' ? (
                  <Printer className="h-4 w-4" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PeriodComparisonModal({
  currentReport,
  previousReport,
  currentLabel,
  previousLabel,
  onClose,
}: {
  currentReport: AnalyticsReportData | null;
  previousReport: AnalyticsReportData | null;
  currentLabel: string;
  previousLabel: string;
  onClose: () => void;
}) {
  const currTotal = currentReport?.totalIncidents ?? 0;
  const prevTotal = previousReport?.totalIncidents ?? null;
  const diff = prevTotal !== null ? currTotal - prevTotal : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compare Reporting Periods"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <h3 className="text-[16px] font-semibold text-[#17243A]">Period Comparison</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close period comparison"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!previousReport ? (
          <p className="text-xs text-[#64748B]">
            Select both <strong>From Date</strong> and <strong>To Date</strong> in the Global Reporting Filters to compare against the previous equivalent period.
          </p>
        ) : (
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between rounded-lg bg-[#F5F8FC] p-2.5">
              <dt className="text-[#64748B]">Current ({currentLabel})</dt>
              <dd className="font-bold text-[#17243A] tabular-nums">{currTotal} incidents</dd>
            </div>
            <div className="flex justify-between rounded-lg bg-[#F5F8FC] p-2.5">
              <dt className="text-[#64748B]">Previous ({previousLabel})</dt>
              <dd className="font-bold text-[#17243A] tabular-nums">{prevTotal} incidents</dd>
            </div>
            <div className="flex justify-between rounded-lg bg-[#EBF3FE] p-2.5">
              <dt className="font-semibold text-[#1769E0]">Net Difference</dt>
              <dd className="font-bold text-[#1769E0] tabular-nums">
                {diff !== null ? (diff > 0 ? `+${diff}` : String(diff)) : '—'}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}
