import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  CloudSun,
  FilePlus2,
  FileText,
  Flag,
  Layers,
  RefreshCw,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AdminUnitRecord,
  AnalyticsReportData,
  DisasterEventRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OperationalZoneRecord,
  OverviewSituationCounts,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { ErrorState, LoadingState, SeverityBadge, StatusBadge } from '@trinetra/shared-ui';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import type { NavRouteId } from '../navigation/routes';
import { fetchPointWeather, type PointWeatherTelemetry } from '../services/intelligence/OpenMeteoService';
import { StatewideMap } from './StatewideMap';

export type TimeRangeOption = '24h' | '7d' | '30d' | 'all';

const TIME_RANGE_LABELS: Record<TimeRangeOption, string> = {
  '24h': 'Last 24 Hours',
  '7d': 'Last 7 Days',
  '30d': 'Last 30 Days',
  all: 'All Time',
};

const AP_TOTAL_DISTRICTS = 26;
const AP_CAPITAL_COORDS = { lat: 16.5062, lng: 80.648 };

function computeDateFrom(range: TimeRangeOption): string | undefined {
  if (range === 'all') return undefined;
  const now = Date.now();
  const hours = range === '24h' ? 24 : range === '7d' ? 24 * 7 : 24 * 30;
  return new Date(now - hours * 60 * 60 * 1000).toISOString();
}

function deriveWeatherCondition(weather: PointWeatherTelemetry): string {
  if (weather.precipitationMm > 0.2) return `Rain (${weather.precipitationMm.toFixed(1)} mm)`;
  if (weather.relativeHumidity >= 78) return 'Humid / Overcast';
  if (weather.relativeHumidity < 50) return 'Clear / Fair';
  return 'Partly Cloudy';
}

function countByKeys(entries: Array<{ label: string; count: number }> | undefined, keys: string[]): number {
  if (!entries) return 0;
  const set = new Set(keys);
  return entries.reduce((sum, item) => (set.has(item.label) ? sum + item.count : sum), 0);
}

export interface LiveSituationMapViewProps {
  apiClient: TrinetraApiClient | null;
  counts: OverviewSituationCounts | null;
  incidents: IncidentSummaryRecord[];
  events: DisasterEventRecord[];
  districts: AdminUnitRecord[];
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  loading: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  resetSignal: number;
  cursorCoords: { lon: number; lat: number } | null;
  onCoordinateHover: (coords: { lon: number; lat: number } | null) => void;
  onToggleLayer: (layerId: string) => void;
  onResetOverview: () => void;
  onRefresh: () => void;
  onSelectIncident: (incidentId: string) => void;
  onNavigateRoute: (route: NavRouteId) => void;
  operationalZones?: OperationalZoneRecord[] | undefined;
  onSelectOperationalZone?: ((zoneId: string) => void) | undefined;
}

export function LiveSituationMapView({
  apiClient,
  counts,
  incidents,
  events,
  districts,
  layers,
  boundaryData,
  loading,
  error,
  lastUpdatedAt,
  resetSignal,
  cursorCoords,
  onCoordinateHover,
  onToggleLayer,
  onResetOverview,
  onRefresh,
  onSelectIncident,
  onNavigateRoute,
  operationalZones = [],
  onSelectOperationalZone,
}: LiveSituationMapViewProps) {
  const [timeRange, setTimeRange] = useState<TimeRangeOption>('24h');
  const [analyticsReport, setAnalyticsReport] = useState<AnalyticsReportData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [weather, setWeather] = useState<PointWeatherTelemetry | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);

  const [pendingIntegrationNotice, setPendingIntegrationNotice] = useState<string | null>(null);

  const loadRangeAnalytics = useCallback(async () => {
    if (!apiClient) return;
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    const dateFrom = computeDateFrom(timeRange);
    const res = await apiClient.getAnalyticsReport(dateFrom ? { dateFrom } : undefined);
    if (res.ok) {
      setAnalyticsReport(res.data);
    } else {
      setAnalyticsError(res.error.message);
    }
    setAnalyticsLoading(false);
  }, [apiClient, timeRange]);

  const loadWeather = useCallback(async () => {
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const data = await fetchPointWeather(AP_CAPITAL_COORDS.lat, AP_CAPITAL_COORDS.lng);
      setWeather(data);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Weather feed unavailable');
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRangeAnalytics();
  }, [loadRangeAnalytics]);

  useEffect(() => {
    void loadWeather();
  }, [loadWeather]);

  const handleDashboardRefresh = () => {
    onRefresh();
    void loadRangeAnalytics();
    void loadWeather();
  };

  const filteredIncidents = useMemo(() => {
    const dateFrom = computeDateFrom(timeRange);
    if (!dateFrom) return incidents;
    const cutoff = Date.parse(dateFrom);
    return incidents.filter((inc) => Date.parse(inc.reported_at) >= cutoff);
  }, [incidents, timeRange]);

  const activeEventsCount = useMemo(
    () => events.filter((e) => e.status === 'active').length,
    [events],
  );

  // Derived KPI metrics from actual backend data (no fabricated numbers)
  const activeIncidentsCount = useMemo(() => {
    if (analyticsReport) {
      return countByKeys(analyticsReport.byStatus, [
        'reported',
        'triaged',
        'dispatched',
        'in_progress',
      ]);
    }
    return counts ? counts.reportedIncidents : null;
  }, [analyticsReport, counts]);

  const criticalAlertsCount = useMemo(() => {
    if (!counts) return null;
    return counts.criticalIncidents + activeEventsCount;
  }, [counts, activeEventsCount]);

  const summaryTotal = analyticsReport
    ? analyticsReport.totalIncidents
    : counts
      ? counts.reportedIncidents
      : null;

  const summaryHighCritical = analyticsReport
    ? countByKeys(analyticsReport.bySeverity, ['high', 'critical'])
    : counts
      ? counts.criticalIncidents
      : null;

  const summaryUnderResponse = analyticsReport
    ? countByKeys(analyticsReport.byStatus, ['triaged', 'dispatched', 'in_progress'])
    : null;

  const summaryResolved = analyticsReport
    ? countByKeys(analyticsReport.byStatus, ['resolved', 'closed'])
    : null;

  const formattedUpdated = lastUpdatedAt
    ? new Date(lastUpdatedAt).toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not yet synced';

  return (
    <div className="space-y-4">
      {/* Top Dashboard Statistics (5 compact cards above the protected map) */}
      <section
        aria-label="Live Situation Key Metrics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        {/* 1. Active Incidents */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FDECEC] text-[#DC4545]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Active Incidents</p>
            <p className="mt-1 text-[24px] leading-none font-bold tracking-tight text-[#17243A] tabular-nums">
              {loading && activeIncidentsCount === null
                ? '...'
                : activeIncidentsCount !== null
                  ? activeIncidentsCount
                  : 'Unavailable'}
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#64748B]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
              <span className="truncate">
                {error
                  ? 'Feed unavailable'
                  : activeIncidentsCount === 0
                    ? 'No active incidents'
                    : `${activeIncidentsCount ?? 0} open in ${TIME_RANGE_LABELS[timeRange].toLowerCase()}`}
              </span>
            </p>
          </div>
        </div>

        {/* 2. Critical Alerts */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <Flag className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Critical Alerts</p>
            <p className="mt-1 text-[24px] leading-none font-bold tracking-tight text-[#17243A] tabular-nums">
              {loading && criticalAlertsCount === null
                ? '...'
                : criticalAlertsCount !== null
                  ? criticalAlertsCount
                  : 'Unavailable'}
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#64748B]">
              <CheckCircle2
                className={`h-3.5 w-3.5 shrink-0 ${
                  criticalAlertsCount === 0 ? 'text-[#159B68]' : 'text-[#E9A23B]'
                }`}
              />
              <span className="truncate">
                {error
                  ? 'Alert feed unavailable'
                  : criticalAlertsCount === 0
                    ? 'All Clear'
                    : `${counts?.criticalIncidents ?? 0} critical, ${activeEventsCount} active events`}
              </span>
            </p>
          </div>
        </div>

        {/* 3. Districts Monitored */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Districts Monitored</p>
            <p className="mt-1 text-[24px] leading-none font-bold tracking-tight text-[#17243A] tabular-nums">
              {loading && districts.length === 0
                ? '...'
                : `${districts.length} / ${AP_TOTAL_DISTRICTS}`}
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[#64748B]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#159B68]" />
              <span className="truncate">
                {districts.length > 0
                  ? `${Math.min(100, Math.round((districts.length / AP_TOTAL_DISTRICTS) * 100))}% Coverage`
                  : 'District catalogue pending'}
              </span>
            </p>
          </div>
        </div>

        {/* 4. Response Teams (no backend table/endpoint exists yet -> honest unavailable state) */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3EFFE] text-[#6D4AFF]">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Response Teams</p>
            <p className="mt-1 text-[18px] leading-tight font-bold tracking-tight text-[#64748B]">
              Unavailable
            </p>
            <p
              className="mt-1.5 truncate text-[11px] text-[#64748B]"
              title="Response team dispatch table/API is not yet connected in @trinetra/api-client"
            >
              Dispatch feed not connected
            </p>
          </div>
        </div>

        {/* 5. AP Weather (Live Open-Meteo telemetry for Amaravati / Vijayawada) */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <CloudSun className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">AP Weather (Now)</p>
            {weatherLoading && !weather ? (
              <p className="mt-1 text-[16px] font-semibold text-[#64748B]">Loading...</p>
            ) : weather ? (
              <>
                <p className="mt-1 text-[24px] leading-none font-bold tracking-tight text-[#17243A] tabular-nums">
                  {Math.round(weather.temperatureC)}°C
                </p>
                <p className="mt-1.5 truncate text-[11px] text-[#64748B]">
                  {deriveWeatherCondition(weather)} •{' '}
                  {new Date(weather.fetchedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-[16px] font-bold text-[#64748B]">Unavailable</p>
                <p className="mt-1.5 truncate text-[11px] text-[#64748B]" title={weatherError ?? undefined}>
                  Weather feed unavailable
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Dashboard-level Status & Time Range Bar (outside the protected map component) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DFE7F0] bg-white px-4 py-2.5 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div className="flex flex-wrap items-center gap-3 text-[#64748B]">
          <span className="font-medium text-[#17243A]">Dashboard Sync</span>
          <span>Last Updated: {formattedUpdated}</span>
          {error && <span className="font-medium text-[#DC4545]">Backend error: {error}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[11px] font-medium text-[#17243A]">
            <Calendar className="h-3.5 w-3.5 text-[#64748B]" />
            <span>Time Range:</span>
            <select
              aria-label="Dashboard Time Range"
              value={timeRange}
              onChange={(e) => setTimeRange(e.target.value as TimeRangeOption)}
              className="bg-transparent font-semibold text-[#17243A] focus:outline-none"
            >
              {Object.entries(TIME_RANGE_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={handleDashboardRefresh}
            disabled={loading || analyticsLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#17243A] hover:bg-[#F5F8FC] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#1769E0] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Protected Existing Map Component — Untouched */}
      <StatewideMap
        layers={layers}
        boundaryData={boundaryData}
        incidents={incidents}
        resetSignal={resetSignal}
        cursorCoords={cursorCoords}
        operationalZones={operationalZones}
        onOperationalZoneSelect={onSelectOperationalZone}
        onCoordinateHover={onCoordinateHover}
        onToggleLayer={onToggleLayer}
        onResetOverview={onResetOverview}
        onSelectIncident={onSelectIncident}
        flyToOnMarkerClick={false}
      />

      {/* Bottom Dashboard Panels: Situation Summary, Recent Activity, Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 1. Situation Summary */}
        <section
          aria-label="Situation Summary"
          className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <BarChart3 className="h-4 w-4 text-[#1769E0]" />
              <span>Situation Summary</span>
            </h2>
            <span className="rounded-full border border-[#BFDBFE] bg-[#EBF3FE] px-2.5 py-0.5 text-[11px] font-medium text-[#1769E0]">
              {TIME_RANGE_LABELS[timeRange]}
            </span>
          </div>

          {analyticsLoading && !analyticsReport && !counts ? (
            <LoadingState message="Loading situation summary..." />
          ) : analyticsError && !counts ? (
            <ErrorState
              title="Situation summary unavailable"
              message={analyticsError}
              onRetry={() => void loadRangeAnalytics()}
            />
          ) : (
            <dl className="divide-y divide-[#EEF2F7] text-[13px]">
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-2 text-[#64748B]">
                  <Users className="h-4 w-4 text-[#64748B]" />
                  <span>Total Incidents</span>
                </dt>
                <dd className="font-bold text-[#17243A] tabular-nums">
                  {summaryTotal !== null ? summaryTotal : 'Unavailable'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-2 text-[#64748B]">
                  <AlertTriangle className="h-4 w-4 text-[#DC4545]" />
                  <span>High / Critical</span>
                </dt>
                <dd className="font-bold text-[#17243A] tabular-nums">
                  {summaryHighCritical !== null ? summaryHighCritical : 'Unavailable'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-2 text-[#64748B]">
                  <CheckCircle2 className="h-4 w-4 text-[#1769E0]" />
                  <span>Under Response</span>
                </dt>
                <dd className="font-bold text-[#17243A] tabular-nums">
                  {summaryUnderResponse !== null ? summaryUnderResponse : 'Unavailable'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-2 text-[#64748B]">
                  <CheckCircle2 className="h-4 w-4 text-[#159B68]" />
                  <span>Resolved ({timeRange === 'all' ? 'All' : timeRange})</span>
                </dt>
                <dd className="font-bold text-[#17243A] tabular-nums">
                  {summaryResolved !== null ? summaryResolved : 'Unavailable'}
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* 2. Recent Activity */}
        <section
          aria-label="Recent Activity"
          className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <Bell className="h-4 w-4 text-[#1769E0]" />
              <span>Recent Activity</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateRoute('overview')}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1769E0] hover:underline"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {loading ? (
            <LoadingState message="Loading recent activity..." />
          ) : error && filteredIncidents.length === 0 ? (
            <ErrorState title="Activity feed unavailable" message={error} onRetry={onRefresh} />
          ) : filteredIncidents.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-4 py-6 text-center">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg border border-[#DFE7F0] bg-white text-[#64748B]">
                <FileText className="h-4 w-4" />
              </div>
              <p className="text-[13px] font-semibold text-[#17243A]">No recent incidents</p>
              <p className="mt-0.5 text-[12px] text-[#64748B]">
                Incident updates for {TIME_RANGE_LABELS[timeRange].toLowerCase()} will appear here once reported.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] text-xs">
              {filteredIncidents.slice(0, 5).map((inc) => (
                <li key={inc.id} className="py-2 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onSelectIncident(inc.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-md p-1 text-left hover:bg-[#F5F8FC]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-[#17243A]">{inc.title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[#64748B]">
                        {inc.districts?.name ?? 'Location pending'} •{' '}
                        {new Date(inc.reported_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <SeverityBadge severity={inc.severity} />
                      <StatusBadge status={inc.current_status} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 3. Quick Actions */}
        <section
          aria-label="Quick Actions"
          className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <Zap className="h-4 w-4 text-[#1769E0]" />
              <span>Quick Actions</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() =>
                setPendingIntegrationNotice(
                  'Incident creation UI form is not yet implemented in Command Centre. The backend endpoint (apiClient.createIncident) exists for future form integration.',
                )
              }
              className="flex items-center gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-3.5 py-3 text-left text-[13px] font-semibold text-[#1769E0] transition-colors hover:bg-[#DCEAFE]"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              <span>Report Incident</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateRoute('overview')}
              className="flex items-center gap-2.5 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-3.5 py-3 text-left text-[13px] font-semibold text-[#9A5B13] transition-colors hover:bg-[#FDECD2]"
            >
              <Bell className="h-4 w-4 shrink-0 text-[#E9A23B]" />
              <span>View Alerts</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateRoute('geographical-intelligence')}
              className="flex items-center gap-2.5 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE] px-3.5 py-3 text-left text-[13px] font-semibold text-[#5B21B6] transition-colors hover:bg-[#EAE2FD]"
            >
              <BarChart3 className="h-4 w-4 shrink-0 text-[#6D4AFF]" />
              <span>District Snapshot</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateRoute('analytics')}
              className="flex items-center gap-2.5 rounded-xl border border-[#BCE8D4] bg-[#EAF7F1] px-3.5 py-3 text-left text-[13px] font-semibold text-[#0F6E49] transition-colors hover:bg-[#D9F1E6]"
            >
              <FileText className="h-4 w-4 shrink-0 text-[#159B68]" />
              <span>Generate Report</span>
            </button>
          </div>

          {pendingIntegrationNotice && (
            <div
              role="status"
              className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] px-3 py-2 text-[11px] text-[#17243A]"
            >
              <span>{pendingIntegrationNotice}</span>
              <button
                type="button"
                onClick={() => setPendingIntegrationNotice(null)}
                className="shrink-0 font-semibold text-[#1769E0] hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
