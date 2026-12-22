'use client';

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
import { useFusionAssessment } from './components/fusion/useFusionAssessment';
import { ApPreloader } from './components/ApPreloader';
import { LoginScreen } from './components/LoginScreen';
import { renderRoute } from './components/RouteWrappers';
import { CommandCentreProvider, useCommandCentre } from './context';
import { CommandCentreLayout } from './components/CommandCentreLayout';
import { INITIAL_AND_PLANNED_LAYERS } from './gis/layerRegistry';
import type { GisLayerDefinition } from './gis/layerRegistry';
import type { FlyTo3DTarget } from './components/intelligence/Hero3DGisView';
import type { NotificationItem } from './components/NotificationPanel';
import type { SelectedGeography } from './components/GeographyInspector';
import type { IntelligenceModuleId } from './config/intelligenceModules';

function CommandCentreGate() {
  const { user, apiClient, loadDashboardData, pending3DTarget: contextPending3DTarget } = useCommandCentre();

  const [activeRoute, setActiveRoute] = useState<'overview' | 'live-map' | 'evidence-reports' | 'analytics' | 'satellite-intelligence' | 'ai-assessment' | 'copilot' | 'map-3d' | 'disaster-intelligence' | 'dam-break' | 'flash-flood' | 'heatwave' | 'rainfall-ews' | 'urban-flood' | 'landslide' | 'geographical-intelligence'>('overview');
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
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<'connected' | 'disconnected'>('disconnected');
  const [focusedIncidentId, setFocusedIncidentId] = useState<string | null>(null);
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | null>(null);
  const [localPending3DTarget, setLocalPending3DTarget] = useState<FlyTo3DTarget | null>(null);
  const fusionState = useFusionAssessment();

  // Merge context pending3DTarget with local state
  const pending3DTarget = contextPending3DTarget ?? localPending3DTarget;
  const setPending3DTarget = setLocalPending3DTarget;

  const loadDashboardDataCallback = useCallback(async () => {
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

  useEffect(() => {
    if (!apiClient) return;
    void loadDashboardDataCallback();
  }, [apiClient, loadDashboardDataCallback]);

  if (user === null) return null;
  if (user === undefined) return <LoginScreen />;

  return (
    <CommandCentreLayout
      activeRoute={activeRoute}
      user={user}
      apiClient={apiClient}
      onNavigateRoute={setActiveRoute}
    >
      {renderRoute(activeRoute)}
    </CommandCentreLayout>
  );
}

function AuthGate() {
  const { status, authError } = useCommandCentre();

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
          <LoadingState message="Supabase Configuration Missing" />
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
      {status === 'unauthenticated' ? <LoginScreen /> : <CommandCentreGate />}
    </>
  );
}

export function App() {
  return (
    <AuthProvider>
      <CommandCentreProvider>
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
        <AuthGate />
      </CommandCentreProvider>
    </AuthProvider>
  );
}

export default App;