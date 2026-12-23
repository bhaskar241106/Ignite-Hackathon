import { useCallback, useEffect, useState } from 'react';
import type {
  AdminUnitRecord,
  DisasterEventRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OperationalZoneRecord,
  OverviewSituationCounts,
} from '@trinetra/api-client';
import { ErrorState } from '@trinetra/shared-ui';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { useFusionAssessment } from './components/fusion/useFusionAssessment';
import { ApPreloader } from './components/ApPreloader';
import { LoginScreen } from './components/LoginScreen';
import { CommandCentreLayout } from './components/CommandCentreLayout';
import { DashboardOverview } from './components/DashboardOverview';
import { GeographicalIntelligenceView } from './components/GeographicalIntelligenceView';
import { LiveSituationMapView } from './components/LiveSituationMapView';
import type { SelectedGeography } from './components/GeographyInspector';
import { ModulePlaceholder } from './components/ModulePlaceholder';
import { EvidenceInspectionView } from './components/EvidenceInspectionView';
import { AnalyticsReportingView } from './components/AnalyticsReportingView';
import { SatelliteIntelligenceView } from './components/SatelliteIntelligenceView';
import { AiAssessmentView } from './components/AiAssessmentView';
import { CopilotView } from './components/CopilotView';
import { IntelligenceModuleRenderer } from './components/intelligence/IntelligenceModuleRenderer';
import { Hero3DGisView, type FlyTo3DTarget } from './components/intelligence/Hero3DGisView';
import { DisasterIntelligence3DView } from './components/intelligence/DisasterIntelligence3DView';
import { OperationalZoneDetailModal } from './components/geo/OperationalAlertZonesPanel';
import type { IntelligenceModuleId } from './config/intelligenceModules';
import type { NotificationItem } from './components/NotificationPanel';
import { INITIAL_AND_PLANNED_LAYERS, type GisLayerDefinition } from './gis/layerRegistry';
import { COMMAND_CENTRE_NAV, type NavRouteId } from './navigation/routes';

function AuthenticatedCommandCentre() {
  const { user, apiClient, signOut } = useAuth();
  const [activeRoute, setActiveRoute] = useState<NavRouteId>('overview');
  const [layers, setLayers] = useState<GisLayerDefinition[]>(INITIAL_AND_PLANNED_LAYERS);
  const [cursorCoords, setCursorCoords] = useState<{ lon: number; lat: number } | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const [counts, setCounts] = useState<OverviewSituationCounts | null>(null);
  const [incidents, setIncidents] = useState<IncidentSummaryRecord[]>([]);
  const [events, setEvents] = useState<DisasterEventRecord[]>([]);
  const [districts, setDistricts] = useState<AdminUnitRecord[]>([]);
  const [mandals, setMandals] = useState<AdminUnitRecord[]>([]);
  const [villages, setVillages] = useState<AdminUnitRecord[]>([]);
  const [selectedDistrictId, setSelectedDistrictId] = useState('');
  const [selectedMandalId, setSelectedMandalId] = useState('');
  const [selectedVillageId, setSelectedVillageId] = useState('');
  const [selectedGeography, setSelectedGeography] = useState<SelectedGeography | null>(null);
  const [boundaryData, setBoundaryData] = useState<Record<string, GeoJsonFeatureCollection>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operationalZones, setOperationalZones] = useState<OperationalZoneRecord[]>([]);
  const [opZonesLoading, setOpZonesLoading] = useState(false);
  const [opZonesError, setOpZonesError] = useState<string | null>(null);
  const [selectedOpZoneId, setSelectedOpZoneId] = useState<string | null>(null);
  const [editingOpZone, setEditingOpZone] = useState<OperationalZoneRecord | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const [focusedIncidentId, setFocusedIncidentId] = useState<string | null>(null);
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | null>(null);
  const [pending3DTarget, setPending3DTarget] = useState<FlyTo3DTarget | null>(null);
  const fusionState = useFusionAssessment();

  const loadDashboardData = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);

    const [countsRes, incRes, evtRes, distRes, stateFcRes, distFcRes, apDistrictsFc] = await Promise.all([
      apiClient.getOverviewSituationCounts(),
      apiClient.listRecentIncidents(10),
      apiClient.listDisasterEvents({ limit: 10 }),
      apiClient.listDistricts({ limit: 50 }),
      apiClient.getAdminBoundariesGeoJson({ level: 'state', simplifyTolerance: 0.005 }),
      apiClient.getAdminBoundariesGeoJson({ level: 'district', simplifyTolerance: 0.002 }),
      typeof fetch === 'function'
        ? fetch('/gis-3d/data/ap_districts.geojson')
            .then((r) => (r.ok ? (r.json() as Promise<GeoJsonFeatureCollection>) : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const firstError =
      (!countsRes.ok && countsRes.error.message) ||
      (!incRes.ok && incRes.error.message) ||
      (!evtRes.ok && evtRes.error.message) ||
      (!distRes.ok && distRes.error.message) ||
      null;

    if (firstError) {
      setError(firstError);
    }

    if (countsRes.ok) setCounts(countsRes.data);
    if (incRes.ok) setIncidents(incRes.data);
    if (evtRes.ok) setEvents(evtRes.data);
    if (distRes.ok) setDistricts(distRes.data);

    const nextBoundaries: Record<string, GeoJsonFeatureCollection> = {};
    if (stateFcRes.ok) nextBoundaries['ap-state-boundary'] = stateFcRes.data;
    if (apDistrictsFc?.features?.length) {
      nextBoundaries['ap-district-boundaries'] = apDistrictsFc;
    } else if (distFcRes.ok) {
      nextBoundaries['ap-district-boundaries'] = distFcRes.data;
    }
    setBoundaryData(nextBoundaries);

    setLastUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, [apiClient]);

  const refreshOperationalZones = useCallback(async () => {
    if (!apiClient) return;
    setOpZonesLoading(true);
    setOpZonesError(null);
    const res = await apiClient.listOperationalZones();
    if (res.ok) {
      setOperationalZones(res.data);
    } else {
      setOpZonesError(res.error.message);
    }
    setOpZonesLoading(false);
  }, [apiClient]);

  useEffect(() => {
    void loadDashboardData();
    void refreshOperationalZones();
  }, [loadDashboardData, refreshOperationalZones]);

  useEffect(() => {
    if (!apiClient) return;
    setRealtimeStatus('connected');
    const unsubscribe = apiClient.subscribeToIncidents(() => {
      setNotifications((prev) => [
        {
          id: `${Date.now()}`,
          category: 'realtime',
          title: 'Incident feed updated via Supabase Realtime',
          timestamp: new Date().toISOString(),
          read: false,
        },
        ...prev.slice(0, 19),
      ]);
      void loadDashboardData();
    });
    return () => {
      setRealtimeStatus('disconnected');
      unsubscribe();
    };
  }, [apiClient, loadDashboardData]);

  const handleToggleLayer = (layerId: string) => {
    setLayers((prev) =>
      prev.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
    );
  };

  const handleSelectDistrict = async (districtId: string) => {
    setSelectedDistrictId(districtId);
    setSelectedMandalId('');
    setSelectedVillageId('');
    setVillages([]);

    const unit = districts.find((d) => d.id === districtId) ?? null;
    setSelectedGeography(unit ? { level: 'district', unit, parentName: 'Andhra Pradesh' } : null);

    if (districtId && apiClient) {
      const res = await apiClient.listMandalsByDistrict(districtId, { limit: 100 });
      if (res.ok) setMandals(res.data);
    } else {
      setMandals([]);
    }
  };

  const handleSelectMandal = async (mandalId: string) => {
    setSelectedMandalId(mandalId);
    setSelectedVillageId('');

    const unit = mandals.find((m) => m.id === mandalId) ?? null;
    const dist = districts.find((d) => d.id === selectedDistrictId);
    setSelectedGeography(
      unit ? { level: 'mandal', unit, parentName: dist?.name ?? 'Andhra Pradesh' } : null,
    );

    if (mandalId && apiClient) {
      const res = await apiClient.listVillagesByMandal(mandalId, { limit: 100 });
      if (res.ok) setVillages(res.data);
    } else {
      setVillages([]);
    }
  };

  const handleSelectVillage = (villageId: string) => {
    setSelectedVillageId(villageId);
    const unit = villages.find((v) => v.id === villageId) ?? null;
    const mandal = mandals.find((m) => m.id === selectedMandalId);
    setSelectedGeography(
      unit ? { level: 'village', unit, parentName: mandal?.name ?? 'Selected Mandal' } : null,
    );
  };

  if (!user) return null;

  const activeNavItem = COMMAND_CENTRE_NAV.find((n) => n.id === activeRoute);

  return (
    <CommandCentreLayout
      activeRoute={activeRoute}
      user={user}
      apiClient={apiClient}
      notifications={notifications}
      realtimeStatus={realtimeStatus}
      onSelectRoute={setActiveRoute}
      onMarkAllNotificationsRead={() =>
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
      }
      onSignOut={() => void signOut()}
      onNavigateToGeography={() => setActiveRoute('geographical-intelligence')}
    >
      {activeRoute === 'overview' && (
        <DashboardOverview
          counts={counts}
          districts={districts}
          incidents={incidents}
          events={events}
          layers={layers}
          boundaryData={boundaryData}
          loading={loading}
          error={error}
          resetSignal={resetSignal}
          cursorCoords={cursorCoords}
          selectedDistrictId={selectedDistrictId}
          selectedMandalId={selectedMandalId}
          selectedVillageId={selectedVillageId}
          mandals={mandals}
          villages={villages}
          selectedGeography={selectedGeography}
          onSelectDistrict={(id) => void handleSelectDistrict(id)}
          onSelectMandal={(id) => void handleSelectMandal(id)}
          onSelectVillage={handleSelectVillage}
          onCoordinateHover={setCursorCoords}
          onToggleLayer={handleToggleLayer}
          onResetOverview={() => {
            setSelectedDistrictId('');
            setSelectedMandalId('');
            setSelectedVillageId('');
            setMandals([]);
            setVillages([]);
            setSelectedGeography(null);
            setResetSignal((n) => n + 1);
          }}
          onRetry={() => void loadDashboardData()}
          apiClient={apiClient}
          user={user}
          initialIncidentId={focusedIncidentId}
          onOpenEvidence={(evId) => {
            setFocusedEvidenceId(evId);
            setActiveRoute('evidence-reports');
          }}
          onSelectIncident={(id) => setFocusedIncidentId(id)}
          fusionSummary={
            fusionState.ranking?.zones?.[0]
              ? {
                  topZoneName: fusionState.ranking.zones[0].mandal_name,
                  topRankScore: fusionState.ranking.zones[0].rank_score,
                  disagreementCount: fusionState.ranking.disagreement_count,
                  totalZones: fusionState.ranking.total_zones,
                }
              : null
          }
          onOpenFusionSpace={() => setActiveRoute('disaster-intelligence')}
          operationalZones={operationalZones}
          onSelectOperationalZone={(id) => setSelectedOpZoneId(id)}
        />
      )}

      {activeRoute === 'live-map' && (
        <LiveSituationMapView
          apiClient={apiClient}
          counts={counts}
          incidents={incidents}
          events={events}
          districts={districts}
          layers={layers}
          boundaryData={boundaryData}
          loading={loading}
          operationalZones={operationalZones}
          onSelectOperationalZone={(id) => setSelectedOpZoneId(id)}
          error={error}
          lastUpdatedAt={lastUpdatedAt}
          resetSignal={resetSignal}
          cursorCoords={cursorCoords}
          onCoordinateHover={setCursorCoords}
          onToggleLayer={handleToggleLayer}
          onResetOverview={() => {
            setSelectedDistrictId('');
            setSelectedMandalId('');
            setSelectedVillageId('');
            setMandals([]);
            setVillages([]);
            setSelectedGeography(null);
            setResetSignal((n) => n + 1);
          }}
          onRefresh={() => void loadDashboardData()}
          onSelectIncident={(id) => {
            setFocusedIncidentId(id);
            setActiveRoute('overview');
          }}
          onNavigateRoute={setActiveRoute}
        />
      )}

      {activeRoute === 'evidence-reports' && (
        <EvidenceInspectionView
          apiClient={apiClient}
          user={user}
          initialEvidenceId={focusedEvidenceId}
          onOpenIncident={(incId) => {
            setFocusedIncidentId(incId);
            setActiveRoute('overview');
          }}
          onNavigateRoute={setActiveRoute}
        />
      )}

      {activeRoute === 'analytics' && (
        <AnalyticsReportingView
          apiClient={apiClient}
          districts={districts}
          layers={layers}
          boundaryData={boundaryData}
          user={user}
          onNavigateRoute={setActiveRoute}
        />
      )}

      {activeRoute === 'satellite-intelligence' && (
        <SatelliteIntelligenceView
          apiClient={apiClient}
          districts={districts}
          districtBoundaryFc={boundaryData['ap-district-boundaries']}
          user={user}
          onNavigateRoute={setActiveRoute}
          operationalZones={operationalZones}
          onSelectOperationalZone={(id) => setSelectedOpZoneId(id)}
        />
      )}

      {activeRoute === 'ai-assessment' && (
        <AiAssessmentView apiClient={apiClient} user={user} fusionState={fusionState} />
      )}

      {activeRoute === 'copilot' && (
        <CopilotView
          apiClient={apiClient}
          user={user}
          onNavigateSource={(route, id) => {
            if (route === 'overview') setFocusedIncidentId(id);
            if (route === 'evidence-reports') setFocusedEvidenceId(id);
            setActiveRoute(route);
          }}
        />
      )}

      {activeRoute === 'map-3d' && (
        <div className="h-[calc(100vh-8rem)] min-h-[560px]">
          <Hero3DGisView
            mode="state"
            pendingFlyTo={
              pending3DTarget ?? {
                id: 'raghu-main',
                name: 'Raghu Engineering College',
                kind: 'landmark',
                lat: 17.9936,
                lng: 83.41677,
                altitude: 650,
                levels: 4,
                description: 'Raghu Engineering College 3D Campus (Dakamarri)',
              }
            }
            incidents={incidents
              .filter((i) => i.current_status !== 'resolved' && i.current_status !== 'closed')
              .map((i) => ({
                id: i.id,
                title: i.title,
                severity: i.severity,
                status: i.current_status,
                lat: Array.isArray(i.location?.coordinates) ? Number(i.location.coordinates[1]) : undefined,
                lng: Array.isArray(i.location?.coordinates) ? Number(i.location.coordinates[0]) : undefined,
                createdAt: i.reported_at,
              }))}
            isNetworkOnline={true}
            className="h-full"
          />
        </div>
      )}

      {activeRoute === 'disaster-intelligence' && (
        <DisasterIntelligence3DView
          apiClient={apiClient}
          districts={districts}
          districtBoundaryFc={boundaryData['ap-district-boundaries']}
          fusionState={fusionState}
        />
      )}

      {(
        ['dam-break', 'flash-flood', 'heatwave', 'rainfall-ews', 'urban-flood', 'landslide'] as const
      ).includes(activeRoute as 'dam-break') && (
        <div className="rounded-lg bg-slate-50 p-4 text-slate-900">
          <IntelligenceModuleRenderer
            moduleId={activeRoute.replace('-', '_') as IntelligenceModuleId}
            districts={districts.map((d) => ({ id: d.id, name: d.name }))}
            incidents={incidents
              .filter((i) => i.current_status !== 'resolved' && i.current_status !== 'closed')
              .map((i) => ({
                id: i.id,
                title: i.title,
                severity: i.severity,
                status: i.current_status,
                lat: Array.isArray(i.location?.coordinates) ? Number(i.location.coordinates[1]) : undefined,
                lng: Array.isArray(i.location?.coordinates) ? Number(i.location.coordinates[0]) : undefined,
                createdAt: i.reported_at,
              }))}
            onInspectIn3D={(target) => {
              setPending3DTarget(target);
              setActiveRoute('map-3d');
            }}
          />
        </div>
      )}

      {activeRoute === 'geographical-intelligence' && (
        <GeographicalIntelligenceView
          apiClient={apiClient}
          user={user}
          districts={districts}
          mandals={mandals}
          villages={villages}
          incidents={incidents}
          layers={layers}
          boundaryData={boundaryData}
          selectedDistrictId={selectedDistrictId}
          selectedMandalId={selectedMandalId}
          selectedVillageId={selectedVillageId}
          selectedGeography={selectedGeography}
          resetSignal={resetSignal}
          cursorCoords={cursorCoords}
          lastUpdatedAt={lastUpdatedAt}
          onSelectDistrict={(id) => void handleSelectDistrict(id)}
          onSelectMandal={(id) => void handleSelectMandal(id)}
          onSelectVillage={handleSelectVillage}
          onCoordinateHover={setCursorCoords}
          onToggleLayer={handleToggleLayer}
          onResetOverview={() => {
            setSelectedDistrictId('');
            setSelectedMandalId('');
            setSelectedVillageId('');
            setMandals([]);
            setVillages([]);
            setSelectedGeography(null);
            setResetSignal((n) => n + 1);
          }}
          operationalZones={operationalZones}
          operationalZonesLoading={opZonesLoading}
          operationalZonesError={opZonesError}
          onRefreshOperationalZones={() => void refreshOperationalZones()}
          onOperationalZoneUpserted={(zone) =>
            setOperationalZones((prev) => {
              const idx = prev.findIndex((z) => z.id === zone.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = zone;
                return next;
              }
              return [zone, ...prev];
            })
          }
          onSelectOperationalZone={(id) => setSelectedOpZoneId(id)}
          editingOperationalZone={editingOpZone}
          onClearEditingOperationalZone={() => setEditingOpZone(null)}
        />
      )}

      {activeNavItem && !activeNavItem.implementedInP04 && (
        <ModulePlaceholder item={activeNavItem} />
      )}
      {selectedOpZoneId && (
        <OperationalZoneDetailModal
          apiClient={apiClient}
          user={user}
          zoneId={selectedOpZoneId}
          onClose={() => setSelectedOpZoneId(null)}
          onUpdated={() => void refreshOperationalZones()}
          onZoomToZone={(bounds) => {
            const centerLat = (bounds[1] + bounds[3]) / 2;
            const centerLng = (bounds[0] + bounds[2]) / 2;
            setPending3DTarget({
              id: selectedOpZoneId,
              name: 'Operational Alert Zone',
              kind: 'landmark',
              lat: centerLat,
              lng: centerLng,
              altitude: 2500,
            });
            setActiveRoute('geographical-intelligence');
          }}
          onEditGeometry={(zone) => {
            setEditingOpZone(zone);
            setActiveRoute('geographical-intelligence');
          }}
        />
      )}
    </CommandCentreLayout>
  );
}

function CommandCentreGate() {
  const { status, authError } = useAuth();
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIntroDone(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);

  if (status === 'loading') {
    return <ApPreloader />;
  }

  if (status === 'config_error') {
    return (
      <div className="pixel-grid-canvas flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md space-y-4">
          <ErrorState
            title="Supabase Configuration Missing"
            message={authError ?? 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required.'}
          />
          <div className="text-center">
            <a
              href="/landing/index.html"
              className="font-mono text-xs font-semibold text-[#111111] underline underline-offset-2 hover:text-[#FA500F]"
            >
              ← Return to TriNetra Public Portal
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <ApPreloader fading={introDone} />
      {status === 'unauthenticated' ? <LoginScreen /> : <AuthenticatedCommandCentre />}
    </>
  );
}

export function App() {
  return (
    <AuthProvider>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center overflow-hidden"
      >
        <img
          src="/ap-emblem-watermark.webp"
          alt=""
          className="w-[min(55vw,440px)] select-none opacity-[0.045]"
        />
      </div>
      <CommandCentreGate />
    </AuthProvider>
  );
}

export default App;
