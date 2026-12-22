import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Download,
  FileText,
  Filter,
  GitCompare,
  MapPin,
  Printer,
  RotateCcw,
  Zap,
} from 'lucide-react';
import type {
  AdminUnitRecord,
  AnalyticsReportData,
  AuthenticatedUserContext,
  EvidenceRecordItem,
  GeoJsonFeatureCollection,
  IncidentCategoryRecord,
  IncidentDetailRecord,
  IncidentSeverity,
  IncidentStatus,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { ErrorState, LoadingState } from '@trinetra/shared-ui';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import type { NavRouteId } from '../navigation/routes';
const LazyTrinetraMap = lazy(() =>
  import('./TrinetraMap').then((m) => ({ default: m.TrinetraMap })),
);
import {
  DonutChartCard,
  HistoricalTrendChart,
  HorizontalBarChartCard,
  SeverityBarChartCard,
  type ChartDatum,
} from './analytics/AnalyticsCharts';
import {
  AiAnalyticalSummaryCard,
  PeriodComparisonModal,
  RecentReportsCard,
  ReportingCentreCard,
  ResponsePerformanceCard,
  type GeneratedReportRecord,
} from './analytics/AnalyticsReportsPanels';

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

function groupCounts(keys: string[]): ChartDatum[] {
  const map = new Map<string, number>();
  for (const k of keys) {
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  if (typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface AnalyticsReportingViewProps {
  apiClient: TrinetraApiClient | null;
  districts?: AdminUnitRecord[];
  layers?: GisLayerDefinition[];
  boundaryData?: Record<string, GeoJsonFeatureCollection>;
  user?: AuthenticatedUserContext | undefined;
  onNavigateRoute?: ((route: NavRouteId) => void) | undefined;
}

export function AnalyticsReportingView({
  apiClient,
  districts = [],
  layers = [],
  boundaryData = {},
  user,
  onNavigateRoute,
}: AnalyticsReportingViewProps) {
  const incidentsSectionRef = useRef<HTMLElement>(null);
  const responseSectionRef = useRef<HTMLDivElement>(null);
  const evidenceSectionRef = useRef<HTMLDivElement>(null);
  const geoSectionRef = useRef<HTMLDivElement>(null);
  const trendsSectionRef = useRef<HTMLDivElement>(null);
  const reportsSectionRef = useRef<HTMLDivElement>(null);

  // Draft & applied filter states
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [appliedFilters, setAppliedFilters] = useState({
    dateFrom: '',
    dateTo: '',
    districtId: '',
    categoryId: '',
    severity: '',
    status: '',
  });

  const [categories, setCategories] = useState<IncidentCategoryRecord[]>([]);
  const [report, setReport] = useState<AnalyticsReportData | null>(null);
  const [previousReport, setPreviousReport] = useState<AnalyticsReportData | null>(null);
  const [incidents, setIncidents] = useState<IncidentDetailRecord[]>([]);
  const [evidenceItems, setEvidenceItems] = useState<EvidenceRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAllDistricts, setShowAllDistricts] = useState(false);
  const [trendInterval, setTrendInterval] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [recentReports, setRecentReports] = useState<GeneratedReportRecord[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!apiClient || typeof apiClient.listIncidentCategories !== 'function') return;
    void apiClient.listIncidentCategories().then((res) => {
      if (res.ok) setCategories(res.data);
    });
  }, [apiClient]);

  const loadAnalytics = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);

    const { dateFrom: df, dateTo: dt, districtId: dId, categoryId: cId, severity, status } =
      appliedFilters;

    const reportPromise = apiClient.getAnalyticsReport({
      ...(df ? { dateFrom: `${df}T00:00:00Z` } : {}),
      ...(dt ? { dateTo: `${dt}T23:59:59Z` } : {}),
    });

    const incPromise =
      typeof apiClient.listIncidentsFiltered === 'function'
        ? apiClient.listIncidentsFiltered({
            limit: 100,
            ...(dId ? { districtId: dId } : {}),
            ...(cId ? { categoryId: cId } : {}),
            ...(severity ? { severity: severity as IncidentSeverity } : {}),
            ...(status ? { status: status as IncidentStatus } : {}),
          })
        : Promise.resolve(null);

    const evPromise =
      typeof apiClient.listEvidenceRecords === 'function'
        ? apiClient.listEvidenceRecords({ limit: 100 })
        : Promise.resolve(null);

    // Optional previous equivalent period comparison when both dates are chosen
    let prevPromise: Promise<Awaited<ReturnType<TrinetraApiClient['getAnalyticsReport']>> | null> =
      Promise.resolve(null);
    if (df && dt) {
      const startMs = Date.parse(`${df}T00:00:00Z`);
      const endMs = Date.parse(`${dt}T23:59:59Z`);
      if (endMs > startMs) {
        const span = endMs - startMs;
        const prevEnd = new Date(startMs - 1000).toISOString();
        const prevStart = new Date(startMs - 1000 - span).toISOString();
        prevPromise = apiClient.getAnalyticsReport({ dateFrom: prevStart, dateTo: prevEnd });
      }
    }

    const [repRes, incRes, evRes, prevRes] = await Promise.all([
      reportPromise,
      incPromise,
      evPromise,
      prevPromise,
    ]);

    if (repRes.ok) setReport(repRes.data);
    else setError(repRes.error.message);

    if (incRes && incRes.ok) setIncidents(incRes.data.items);
    if (evRes && evRes.ok) setEvidenceItems(evRes.data.items);
    setPreviousReport(prevRes && prevRes.ok ? prevRes.data : null);

    setLoading(false);
  }, [apiClient, appliedFilters]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  // Apply date-range filtering to detailed incident & evidence arrays for strict consistency
  const filteredIncidents = useMemo(() => {
    const startMs = appliedFilters.dateFrom
      ? Date.parse(`${appliedFilters.dateFrom}T00:00:00Z`)
      : null;
    const endMs = appliedFilters.dateTo
      ? Date.parse(`${appliedFilters.dateTo}T23:59:59Z`)
      : null;

    return incidents.filter((inc) => {
      const ts = Date.parse(inc.reported_at);
      if (startMs !== null && ts < startMs) return false;
      if (endMs !== null && ts > endMs) return false;
      return true;
    });
  }, [appliedFilters.dateFrom, appliedFilters.dateTo, incidents]);

  const filteredEvidence = useMemo(() => {
    const startMs = appliedFilters.dateFrom
      ? Date.parse(`${appliedFilters.dateFrom}T00:00:00Z`)
      : null;
    const endMs = appliedFilters.dateTo
      ? Date.parse(`${appliedFilters.dateTo}T23:59:59Z`)
      : null;

    return evidenceItems.filter((ev) => {
      const ts = Date.parse(ev.created_at);
      if (startMs !== null && ts < startMs) return false;
      if (endMs !== null && ts > endMs) return false;
      return true;
    });
  }, [appliedFilters.dateFrom, appliedFilters.dateTo, evidenceItems]);

  const hasSubFilters = Boolean(
    appliedFilters.districtId ||
      appliedFilters.categoryId ||
      appliedFilters.severity ||
      appliedFilters.status,
  );

  // Use detailed filteredIncidents when sub-filters are active or incidents are loaded; fall back to report aggregates
  const useIncidentList = hasSubFilters || incidents.length > 0;

  const byCategory = useMemo(
    () =>
      useIncidentList
        ? groupCounts(
            filteredIncidents.map((i) => i.incident_categories?.display_name ?? 'Uncategorized'),
          )
        : (report?.byCategory ?? []),
    [filteredIncidents, report?.byCategory, useIncidentList],
  );

  const byDistrict = useMemo(
    () =>
      useIncidentList
        ? groupCounts(filteredIncidents.map((i) => i.districts?.name ?? 'Unassigned'))
        : (report?.byDistrict ?? []),
    [filteredIncidents, report?.byDistrict, useIncidentList],
  );

  const byStatus = useMemo(
    () =>
      useIncidentList
        ? groupCounts(filteredIncidents.map((i) => i.current_status))
        : (report?.byStatus ?? []),
    [filteredIncidents, report?.byStatus, useIncidentList],
  );

  const bySeverity = useMemo(
    () =>
      useIncidentList
        ? groupCounts(filteredIncidents.map((i) => i.severity))
        : (report?.bySeverity ?? []),
    [filteredIncidents, report?.bySeverity, useIncidentList],
  );

  const trendPoints = useMemo(() => {
    if (!useIncidentList) return report?.incidentTrend ?? [];
    const map = new Map<string, number>();
    for (const inc of filteredIncidents) {
      const day = inc.reported_at.slice(0, 10);
      map.set(day, (map.get(day) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count }));
  }, [filteredIncidents, report?.incidentTrend, useIncidentList]);

  // 6 KPI calculations
  const totalIncidents = useIncidentList
    ? filteredIncidents.length
    : (report?.totalIncidents ?? 0);

  const resolvedIncidents = byStatus
    .filter((s) => s.label === 'resolved' || s.label === 'closed')
    .reduce((sum, s) => sum + s.count, 0);

  const activeIncidents = Math.max(0, totalIncidents - resolvedIncidents);
  const criticalIncidents = bySeverity.find((s) => s.label === 'critical')?.count ?? 0;

  const totalEvidence =
    evidenceItems.length > 0 ? filteredEvidence.length : (report?.totalEvidence ?? 0);

  const verifiedEvidence =
    evidenceItems.length > 0
      ? filteredEvidence.filter((e) => e.verification_status === 'independently_verified').length
      : (report?.byVerification.find((v) => v.label === 'independently_verified')?.count ?? 0);

  const verificationRatePct =
    totalEvidence > 0 ? ((verifiedEvidence / totalEvidence) * 100).toFixed(1) : null;
  const resolutionRatePct =
    totalIncidents > 0 ? ((resolvedIncidents / totalIncidents) * 100).toFixed(1) : null;

  const evidenceByType = useMemo(
    () => groupCounts(filteredEvidence.map((e) => e.source_type.replace(/_/g, ' '))),
    [filteredEvidence],
  );

  // Data quality checks
  const missingDistrictCount = filteredIncidents.filter((i) => !i.district_id).length;
  const selectedDistrictName =
    districts.find((d) => d.id === appliedFilters.districtId)?.name ?? null;

  const incidentMarkers: GeoJsonFeatureCollection = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: filteredIncidents
        .filter((i) => i.location && Array.isArray(i.location.coordinates))
        .map((i) => ({
          type: 'Feature',
          id: i.id,
          geometry: i.location as unknown as Record<string, unknown>,
          properties: { id: i.id, title: i.title, severity: i.severity },
        })),
    }),
    [filteredIncidents],
  );

  const periodLabel = `${appliedFilters.dateFrom || 'Inception'} to ${appliedFilters.dateTo || 'Present'}`;

  const handleGenerateReport = (reportType: string, format: 'CSV' | 'JSON' | 'Print/PDF') => {
    if (!report) return;
    if (format === 'Print/PDF') {
      window.print();
    }
    const content =
      format === 'JSON'
        ? JSON.stringify(
            {
              reportType,
              generatedAt: new Date().toISOString(),
              generatedBy: user?.email ?? user?.fullName ?? 'Command Centre User',
              period: periodLabel,
              filters: appliedFilters,
              kpis: {
                totalIncidents,
                activeIncidents,
                resolvedIncidents,
                criticalIncidents,
                totalEvidence,
                verifiedEvidence,
              },
              byCategory,
              byDistrict,
              byStatus,
              bySeverity,
            },
            null,
            2,
          )
        : buildAnalyticsCsv(report);

    const ext = format === 'JSON' ? 'json' : 'csv';
    const mime = format === 'JSON' ? 'application/json' : 'text/csv;charset=utf-8;';
    const filename = `trinetra-${reportType.toLowerCase().replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.${ext}`;

    if (format !== 'Print/PDF') {
      triggerDownload(filename, content, mime);
    }

    setRecentReports((prev) => [
      {
        id: `${Date.now()}`,
        name: reportType,
        type: reportType,
        period: periodLabel,
        generatedAt: new Date().toISOString(),
        generatedBy: user?.email ?? user?.fullName ?? 'Command Centre User',
        format,
        content,
        mimeType: mime,
        filename,
      },
      ...prev.slice(0, 9),
    ]);
  };

  const handleExportCsv = () => {
    if (!report) return;
    handleGenerateReport('TRINETRA Situation Report', 'CSV');
  };

  return (
    <div className="space-y-4">
      {/* Section 4: Global Reporting Filters */}
      <section
        aria-label="Global Reporting Filters"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[10px] font-semibold text-[#64748B]">From</label>
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-[#64748B]">To</label>
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[#17243A]"
            />
          </div>

          {districts.length > 0 && (
            <div>
              <label className="block text-[10px] font-semibold text-[#64748B]">District</label>
              <select
                aria-label="Filter by district"
                value={districtId}
                onChange={(e) => setDistrictId(e.target.value)}
                className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
              >
                <option value="">All Districts</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {categories.length > 0 && (
            <div>
              <label className="block text-[10px] font-semibold text-[#64748B]">Category</label>
              <select
                aria-label="Filter by category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.display_name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-[10px] font-semibold text-[#64748B]">Severity</label>
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
            >
              <option value="">All Levels</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="moderate">Moderate</option>
              <option value="low">Low</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-[#64748B]">Status</label>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mt-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[#17243A]"
            >
              <option value="">All Status</option>
              <option value="reported">Reported</option>
              <option value="triaged">Triaged</option>
              <option value="dispatched">Dispatched</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setAppliedFilters({
                  dateFrom,
                  dateTo,
                  districtId,
                  categoryId,
                  severity: severityFilter,
                  status: statusFilter,
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-[#1769E0] px-3 py-1.5 font-semibold text-white hover:bg-[#1357BD]"
            >
              <Filter className="h-3.5 w-3.5" />
              <span>Apply</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setDistrictId('');
                setCategoryId('');
                setSeverityFilter('');
                setStatusFilter('');
                setAppliedFilters({
                  dateFrom: '',
                  dateTo: '',
                  districtId: '',
                  categoryId: '',
                  severity: '',
                  status: '',
                });
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 font-medium text-[#64748B] hover:bg-[#F5F8FC]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] pt-2 text-[11px] text-[#64748B]">
          <span>
            <Calendar className="mr-1 inline h-3.5 w-3.5 text-[#1769E0]" />
            Data Period: <strong className="text-[#17243A]">{periodLabel}</strong>
            {selectedDistrictName && ` • District: ${selectedDistrictName}`}
          </span>
          <span>
            Last Updated:{' '}
            <strong className="text-[#17243A]">
              {report ? new Date(report.generatedAt).toLocaleString() : 'Syncing...'}
            </strong>
          </span>
        </div>
      </section>

      {loading && <LoadingState message="Computing analytics from Supabase..." />}
      {error && <ErrorState message={error} onRetry={() => void loadAnalytics()} />}

      {!loading && !error && report && (
        <>
          {/* Section 5: 6 Prominent Operational KPI Cards */}
          <section
            aria-label="Operational Analytics KPIs"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          >
            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Total Incidents</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
                {totalIncidents}
              </p>
              <p className="mt-1.5 text-[10px] text-[#64748B]">
                {previousReport
                  ? `${totalIncidents - previousReport.totalIncidents >= 0 ? '+' : ''}${totalIncidents - previousReport.totalIncidents} vs prev. period`
                  : 'Period delta unavailable'}
              </p>
            </div>

            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Active Incidents</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#1769E0] tabular-nums">
                {activeIncidents}
              </p>
              <p className="mt-1.5 text-[10px] text-[#64748B]">Open / under response</p>
            </div>

            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Resolved Incidents</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#159B68] tabular-nums">
                {resolvedIncidents}
              </p>
              <p className="mt-1.5 text-[10px] text-[#159B68]">
                {resolutionRatePct !== null ? `${resolutionRatePct}% resolution rate` : '0%'}
              </p>
            </div>

            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Critical Incidents</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#DC4545] tabular-nums">
                {criticalIncidents}
              </p>
              <p className="mt-1.5 text-[10px] text-[#64748B]">Highest priority tier</p>
            </div>

            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Evidence Records</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
                {totalEvidence}
              </p>
              <p className="mt-1.5 text-[10px] text-[#64748B]">Multimodal attachments</p>
            </div>

            <div className="rounded-xl border border-[#DFE7F0] bg-white p-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
              <p className="text-[11px] font-medium text-[#64748B]">Verification Rate</p>
              <p className="mt-1 text-[24px] leading-none font-bold text-[#1769E0] tabular-nums">
                {verificationRatePct !== null ? `${verificationRatePct}%` : '—'}
              </p>
              <p className="mt-1.5 text-[10px] text-[#64748B]">
                {verifiedEvidence} / {totalEvidence} Verified
              </p>
            </div>
          </section>

          {/* Section Navigation Pills */}
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#DFE7F0] bg-white p-2 text-xs">
            {[
              { label: 'Incident Analytics', ref: incidentsSectionRef },
              { label: 'Trends & Forecast', ref: trendsSectionRef },
              { label: 'Geographical Analytics', ref: geoSectionRef },
              { label: 'Response Performance', ref: responseSectionRef },
              { label: 'Evidence Analytics', ref: evidenceSectionRef },
              { label: 'Reports', ref: reportsSectionRef },
            ].map((pill) => (
              <button
                key={pill.label}
                type="button"
                onClick={() => pill.ref.current?.scrollIntoView({ behavior: 'smooth' })}
                className="rounded-lg px-3 py-1.5 font-medium text-[#64748B] hover:bg-[#EBF3FE] hover:text-[#1769E0]"
              >
                {pill.label}
              </button>
            ))}
          </div>

          {/* Section 6: Incident Analytics Workspace */}
          <section ref={incidentsSectionRef} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DonutChartCard
              title="Incidents by Category"
              centerLabel="Incidents"
              data={byCategory}
            />
            <HorizontalBarChartCard
              title="Incidents by District (Top 10)"
              data={byDistrict}
              showAll={showAllDistricts}
              onToggleShowAll={() => setShowAllDistricts((v) => !v)}
              onSelectDistrict={(name) => {
                const matched = districts.find(
                  (d) => d.name.trim().toLowerCase() === name.trim().toLowerCase(),
                );
                if (matched) {
                  setDistrictId(matched.id);
                  setAppliedFilters((prev) => ({ ...prev, districtId: matched.id }));
                }
              }}
            />
            <DonutChartCard
              title="Incidents by Status"
              centerLabel="Incidents"
              data={byStatus}
            />
            <SeverityBarChartCard data={bySeverity} />
          </section>

          {/* Section 7: Historical Incident Trend */}
          <div ref={trendsSectionRef}>
            <HistoricalTrendChart
              points={trendPoints}
              interval={trendInterval}
              onChangeInterval={setTrendInterval}
            />
          </div>

          {/* Sections 8 & 9: Geographical Incident Distribution + Response Performance */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section
              ref={geoSectionRef}
              aria-label="Geographical Incident Distribution"
              className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-6"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
                  <MapPin className="h-4 w-4 text-[#1769E0]" />
                  <span>Geographical Incident Distribution</span>
                </h3>
                {onNavigateRoute && (
                  <button
                    type="button"
                    onClick={() => onNavigateRoute('geographical-intelligence')}
                    className="rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
                  >
                    View on Map
                  </button>
                )}
              </div>

              {layers.length > 0 ? (
                <div className="h-64 overflow-hidden rounded-xl border border-[#DFE7F0]">
                  <Suspense fallback={<LoadingState message="Loading map..." />}>
                    <LazyTrinetraMap
                      layers={layers}
                      boundaryData={boundaryData}
                      incidentMarkers={incidentMarkers}
                      selectedDistrictName={selectedDistrictName}
                      flyToOnMarkerClick={false}
                    />
                  </Suspense>
                </div>
              ) : (
                <div className="flex h-48 items-center justify-center rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] text-xs text-[#64748B]">
                  {byDistrict.length} district(s) with incident records in current selection.
                </div>
              )}
            </section>

            <div ref={responseSectionRef} className="lg:col-span-6">
              <ResponsePerformanceCard incidents={filteredIncidents} />
            </div>
          </div>

          {/* Sections 10 & 11: Evidence Analytics + AI Analytical Summary */}
          <div ref={evidenceSectionRef} className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DonutChartCard
              title="Evidence Analytics (By Type)"
              centerLabel="Evidence"
              data={
                evidenceByType.length > 0
                  ? evidenceByType
                  : report.byVerification.map((v) => ({ label: v.label, count: v.count }))
              }
            />
            <AiAnalyticalSummaryCard
              totalIncidents={totalIncidents}
              topDistrict={byDistrict[0]?.label ?? null}
              topCategory={byCategory[0]?.label ?? null}
              verificationRatePct={verificationRatePct}
              resolutionRatePct={resolutionRatePct}
              periodLabel={periodLabel}
            />
          </div>

          {/* Section 16: Data Quality Warnings */}
          {missingDistrictCount > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-4 py-2.5 text-xs text-[#9A5B13]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#E9A23B]" />
              <span>
                <strong>Data Quality Notice:</strong> {missingDistrictCount} incident(s) in the
                current filter lack an assigned district identifier.
              </span>
            </div>
          )}

          {/* Sections 13 & 14: Reporting Centre + Recent Reports */}
          <div ref={reportsSectionRef} className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <ReportingCentreCard onGenerateReport={handleGenerateReport} />
            </div>
            <div className="lg:col-span-4">
              <RecentReportsCard
                reports={recentReports}
                onDownload={(rep) => {
                  if (rep.format === 'Print/PDF') window.print();
                  else triggerDownload(rep.filename, rep.content, rep.mimeType);
                }}
              />
            </div>
          </div>

          {/* Section 15: Quick Actions */}
          <section
            aria-label="Analytics Quick Actions"
            className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
          >
            <div className="mb-3 flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#1769E0]" />
              <h3 className="text-[15px] font-semibold text-[#17243A]">Quick Actions</h3>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <button
                type="button"
                onClick={() => handleGenerateReport('Comprehensive State Report', 'CSV')}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-2.5 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
              >
                <BarChart3 className="h-4 w-4" />
                <span>Generate Report</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#BCE8D4] bg-[#EAF7F1] px-3 py-2.5 text-xs font-semibold text-[#0F6E49] hover:bg-[#D9F1E6]"
              >
                <Download className="h-4 w-4" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE] px-3 py-2.5 text-xs font-semibold text-[#5B21B6] hover:bg-[#EAE2FD]"
              >
                <Printer className="h-4 w-4" />
                <span>Print Report</span>
              </button>

              <button
                type="button"
                onClick={() => setCompareOpen(true)}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-3 py-2.5 text-xs font-semibold text-[#9A5B13] hover:bg-[#FDECD2]"
              >
                <GitCompare className="h-4 w-4" />
                <span>Compare Periods</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setScheduleNotice(
                    'Scheduled report delivery is a planned future integration and requires a backend cron/email job service.',
                  )
                }
                className="flex items-center justify-center gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] px-3 py-2.5 text-xs font-semibold text-[#17243A] hover:bg-[#EBF3FE]"
              >
                <FileText className="h-4 w-4 text-[#1769E0]" />
                <span>Schedule Report</span>
              </button>
            </div>

            {scheduleNotice && (
              <div
                role="status"
                className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] px-3 py-2 text-xs text-[#17243A]"
              >
                <span>{scheduleNotice}</span>
                <button
                  type="button"
                  onClick={() => setScheduleNotice(null)}
                  className="font-semibold text-[#1769E0] hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {compareOpen && (
        <PeriodComparisonModal
          currentReport={report}
          previousReport={previousReport}
          currentLabel={periodLabel}
          previousLabel="Previous equivalent period"
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}
