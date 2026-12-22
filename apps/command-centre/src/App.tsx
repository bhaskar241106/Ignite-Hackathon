import { useCallback, useEffect, useState } from 'react';
import type {
  AdminUnitRecord,
  DisasterEventRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OverviewSituationCounts,
} from '@trinetra/api-client';
import { ErrorState, LoadingState } from '@trinetra/shared-ui';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { LoginScreen } from './components/LoginScreen';
import { CommandCentreLayout } from './components/CommandCentreLayout';
import { DashboardOverview } from './components/DashboardOverview';
import { StatewideMap } from './components/StatewideMap';
import { GeographyInspector, type SelectedGeography } from './components/GeographyInspector';
import { LayerControlPanel } from './components/LayerControlPanel';
import { ModulePlaceholder } from './components/ModulePlaceholder';
import { IncidentManagementView } from './components/IncidentManagementView';
import { EvidenceInspectionView } from './components/EvidenceInspectionView';
import { DisasterEventsView } from './components/DisasterEventsView';
import { AnalyticsReportingView } from './components/AnalyticsReportingView';
import { ExternalDatasetCataloguePanel } from './components/ExternalDatasetCataloguePanel';
import { SatelliteIntelligenceView } from './components/SatelliteIntelligenceView';
import { AiAssessmentView } from './components/AiAssessmentView';
import { CopilotView } from './components/CopilotView';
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
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const [focusedIncidentId, setFocusedIncidentId] = useState<string | null>(null);
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | null>(null);

  const loadDashboardData = useCallback(async () => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);

    const [countsRes, incRes, evtRes, distRes, stateFcRes, distFcRes] = await Promise.all([
      apiClient.getOverviewSituationCounts(),
      apiClient.listRecentIncidents(10),
      apiClient.listDisasterEvents({ limit: 10 }),
      apiClient.listDistricts({ limit: 50 }),
      apiClient.getAdminBoundariesGeoJson({ level: 'state', simplifyTolerance: 0.005 }),
      apiClient.getAdminBoundariesGeoJson({ level: 'district', simplifyTolerance: 0.002 }),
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
    if (distFcRes.ok) nextBoundaries['ap-district-boundaries'] = distFcRes.data;
    setBoundaryData(nextBoundaries);

    setLoading(false);
  }, [apiClient]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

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
          onResetOverview={() => setResetSignal((n) => n + 1)}
          onRetry={() => void loadDashboardData()}
        />
      )}

      {activeRoute === 'live-map' && (
        <StatewideMap
          layers={layers}
          boundaryData={boundaryData}
          incidents={incidents}
          resetSignal={resetSignal}
          cursorCoords={cursorCoords}
          onCoordinateHover={setCursorCoords}
          onToggleLayer={handleToggleLayer}
          onResetOverview={() => setResetSignal((n) => n + 1)}
          onSelectIncident={(id) => {
            setFocusedIncidentId(id);
            setActiveRoute('incidents');
          }}
          flyToOnMarkerClick={false}
        />
      )}

      {activeRoute === 'incidents' && (
        <IncidentManagementView
          apiClient={apiClient}
          user={user}
          districts={districts}
          initialIncidentId={focusedIncidentId}
          onOpenEvidence={(evId) => {
            setFocusedEvidenceId(evId);
            setActiveRoute('evidence-reports');
          }}
        />
      )}

      {activeRoute === 'disaster-events' && (
        <DisasterEventsView
          apiClient={apiClient}
          onOpenIncident={(incId) => {
            setFocusedIncidentId(incId);
            setActiveRoute('incidents');
          }}
        />
      )}

      {activeRoute === 'evidence-reports' && (
        <EvidenceInspectionView
          apiClient={apiClient}
          user={user}
          initialEvidenceId={focusedEvidenceId}
          onOpenIncident={(incId) => {
            setFocusedIncidentId(incId);
            setActiveRoute('incidents');
          }}
        />
      )}

      {activeRoute === 'analytics' && <AnalyticsReportingView apiClient={apiClient} />}

      {activeRoute === 'satellite-intelligence' && (
        <SatelliteIntelligenceView apiClient={apiClient} />
      )}

      {activeRoute === 'ai-assessment' && <AiAssessmentView apiClient={apiClient} user={user} />}

      {activeRoute === 'copilot' && (
        <CopilotView
          apiClient={apiClient}
          user={user}
          onNavigateSource={(route, id) => {
            if (route === 'incidents') setFocusedIncidentId(id);
            if (route === 'evidence-reports') setFocusedEvidenceId(id);
            setActiveRoute(route);
          }}
        />
      )}

      {activeRoute === 'geographical-intelligence' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-4 rounded border border-slate-800 bg-slate-900 p-3">
            <GeographyInspector
              districts={districts}
              mandals={mandals}
              villages={villages}
              selectedDistrictId={selectedDistrictId}
              selectedMandalId={selectedMandalId}
              selectedVillageId={selectedVillageId}
              searchQuery=""
              searchResults={[]}
              selectedGeography={selectedGeography}
              onSelectDistrict={(id) => void handleSelectDistrict(id)}
              onSelectMandal={(id) => void handleSelectMandal(id)}
              onSelectVillage={handleSelectVillage}
              onSearchChange={() => {}}
              onResetOverview={() => setResetSignal((n) => n + 1)}
            />
            <LayerControlPanel layers={layers} onToggleLayer={handleToggleLayer} />
            <ExternalDatasetCataloguePanel apiClient={apiClient} />
          </div>
          <div className="lg:col-span-2">
            <StatewideMap
              layers={layers}
              boundaryData={boundaryData}
              incidents={incidents}
              resetSignal={resetSignal}
              cursorCoords={cursorCoords}
              onCoordinateHover={setCursorCoords}
              onToggleLayer={handleToggleLayer}
              onResetOverview={() => setResetSignal((n) => n + 1)}
              flyToOnMarkerClick={false}
            />
          </div>
        </div>
      )}

      {activeNavItem && !activeNavItem.implementedInP04 && (
        <ModulePlaceholder item={activeNavItem} />
      )}
    </CommandCentreLayout>
  );
}

function CommandCentreGate() {
  const { status, authError } = useAuth();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <LoadingState message="Verifying TRINETRA session..." />
      </div>
    );
  }

  if (status === 'config_error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
        <div className="max-w-md">
          <ErrorState
            title="Supabase Configuration Missing"
            message={authError ?? 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required.'}
          />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <LoginScreen />;
  }

  return <AuthenticatedCommandCentre />;
}

export function App() {
  return (
    <AuthProvider>
      <CommandCentreGate />
    </AuthProvider>
  );
}

export default App;
