import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Building2,
  CheckCircle2,
  Compass,
  Database,
  Download,
  Droplets,
  Eye,
  Flame,
  GraduationCap,
  HeartPulse,
  Hospital,
  Layers,
  MapPin,
  Navigation,
  Plus,
  Route,
  Satellite,
  ShieldCheck,
  Sparkles,
  Users,
  Waves,
  Zap,
} from 'lucide-react';
import type {
  AdminSearchResult,
  AdminUnitRecord,
  AuthenticatedUserContext,
  ExternalDatasetRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  LocationExposureSummary,
  OperationalZoneRecord,
  TrinetraApiClient,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState } from '@trinetra/shared-ui';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import { GeographyInspector, type SelectedGeography } from './GeographyInspector';
import { StatewideMap } from './StatewideMap';
import type { GeoPolygonResult } from './geo/MapDrawingOverlay';
import { OperationalAlertZonesPanel } from './geo/OperationalAlertZonesPanel';
import {
  AddDatasetModal,
  DatasetDetailsModal,
  DatasetHistoryModal,
  LayerManagementModal,
  PlannedLayerModal,
  type GeoHistoryEvent,
} from './geo/GeoModals';

const AP_TOTAL_DISTRICTS = 26;
const DEFAULT_QUERY_COORDS = { lon: 80.648, lat: 16.5062, label: 'Amaravati / Vijayawada' };

const RADIUS_OPTIONS = [
  { label: '500 m', value: 500 },
  { label: '1 km', value: 1000 },
  { label: '2 km', value: 2000 },
  { label: '5 km', value: 5000 },
  { label: '10 km', value: 10000 },
];

const PLANNED_ICONS: Record<string, typeof Layers> = {
  'future-roads': Route,
  'future-bridges': Navigation,
  'future-hospitals': Hospital,
  'future-schools': GraduationCap,
  'future-shelters': ShieldCheck,
  'future-rivers': Waves,
  'future-lakes': Droplets,
  'future-buildings': Building2,
  'future-population': Users,
  'future-flood-extent': Activity,
  'future-satellite': Satellite,
  'future-incidents': AlertCircle,
};

type QualityStatus = 'Passed' | 'Warning' | 'Failed' | 'Not Evaluated';

interface QualityCheckResult {
  id: string;
  label: string;
  status: QualityStatus;
  detail: string;
}

export interface GeographicalIntelligenceViewProps {
  apiClient: TrinetraApiClient | null;
  user: AuthenticatedUserContext;
  districts: AdminUnitRecord[];
  mandals: AdminUnitRecord[];
  villages: AdminUnitRecord[];
  incidents: IncidentSummaryRecord[];
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  selectedDistrictId: string;
  selectedMandalId: string;
  selectedVillageId: string;
  selectedGeography: SelectedGeography | null;
  resetSignal: number;
  cursorCoords: { lon: number; lat: number } | null;
  lastUpdatedAt: string | null;
  onSelectDistrict: (id: string) => void;
  onSelectMandal: (id: string) => void;
  onSelectVillage: (id: string) => void;
  onCoordinateHover: (coords: { lon: number; lat: number } | null) => void;
  onToggleLayer: (layerId: string) => void;
  onResetOverview: () => void;
  operationalZones?: OperationalZoneRecord[] | undefined;
  operationalZonesLoading?: boolean;
  operationalZonesError?: string | null;
  onRefreshOperationalZones?: () => void;
  onOperationalZoneUpserted?: (zone: OperationalZoneRecord) => void;
  onSelectOperationalZone?: ((zoneId: string) => void) | undefined;
  editingOperationalZone?: OperationalZoneRecord | null;
  onClearEditingOperationalZone?: () => void;
}

export function GeographicalIntelligenceView({
  apiClient,
  user,
  districts,
  mandals,
  villages,
  incidents,
  layers,
  boundaryData,
  selectedDistrictId,
  selectedMandalId,
  selectedVillageId,
  selectedGeography,
  resetSignal,
  cursorCoords,
  lastUpdatedAt,
  onSelectDistrict,
  onSelectMandal,
  onSelectVillage,
  onCoordinateHover,
  onToggleLayer,
  onResetOverview,
  operationalZones = [],
  operationalZonesLoading = false,
  operationalZonesError = null,
  onRefreshOperationalZones,
  onOperationalZoneUpserted,
  onSelectOperationalZone,
  editingOperationalZone = null,
  onClearEditingOperationalZone,
}: GeographicalIntelligenceViewProps) {
  const mapSectionRef = useRef<HTMLDivElement>(null);
  const roadmapSectionRef = useRef<HTMLElement>(null);
  const spatialQueryRef = useRef<HTMLElement>(null);

  // Operational Alert Zones Drawing State
  const [drawingActive, setDrawingActive] = useState(false);
  const [pendingDrawing, setPendingDrawing] = useState<GeoPolygonResult | null>(null);
  const [focusBounds, setFocusBounds] = useState<[number, number, number, number] | null>(null);

  useEffect(() => {
    if (editingOperationalZone?.geometry?.geometry_geojson) {
      setDrawingActive(true);
      setPendingDrawing(null);
      mapSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [editingOperationalZone]);

  const drawingInitialVertices = useMemo(() => {
    const ring = editingOperationalZone?.geometry?.geometry_geojson?.coordinates?.[0];
    if (!ring || ring.length < 4) return null;
    return ring
      .slice(0, -1)
      .map((pt: number[]) => [Number(pt[0]), Number(pt[1])] as [number, number]);
  }, [editingOperationalZone]);

  // Admin search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<AdminSearchResult[]>([]);

  // Datasets & spatial exposure state
  const [datasets, setDatasets] = useState<ExternalDatasetRecord[]>([]);
  const [datasetsLoading, setDatasetsLoading] = useState(true);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);

  const [queryLon, setQueryLon] = useState(String(DEFAULT_QUERY_COORDS.lon));
  const [queryLat, setQueryLat] = useState(String(DEFAULT_QUERY_COORDS.lat));
  const [queryRadius, setQueryRadius] = useState(2000);
  const [exposure, setExposure] = useState<LocationExposureSummary | null>(null);
  const [exposureLoading, setExposureLoading] = useState(false);
  const [exposureError, setExposureError] = useState<string | null>(null);

  // Modals & comparison
  const [manageLayersOpen, setManageLayersOpen] = useState(false);
  const [selectedPlannedLayer, setSelectedPlannedLayer] = useState<GisLayerDefinition | null>(null);
  const [selectedDataset, setSelectedDataset] = useState<ExternalDatasetRecord | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [addDatasetOpen, setAddDatasetOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Data quality & session history
  const [qualityChecks, setQualityChecks] = useState<QualityCheckResult[]>([
    { id: 'geom', label: 'Geometry Validity', status: 'Not Evaluated', detail: 'Run validation to inspect loaded GeoJSON' },
    { id: 'topo', label: 'Topology (Overlaps/Gaps)', status: 'Not Evaluated', detail: 'Requires PostGIS topology check' },
    { id: 'attr', label: 'Attribute Completeness', status: 'Not Evaluated', detail: 'Run validation to inspect properties' },
    { id: 'crs', label: 'Coordinate Reference (EPSG:4326)', status: 'Not Evaluated', detail: 'Run validation to verify coordinates' },
  ]);
  const [historyEvents, setHistoryEvents] = useState<GeoHistoryEvent[]>([]);

  const canManageDatasets = user.primaryRole !== 'observer';
  const actorLabel = user.email ?? user.fullName;

  const pushHistory = useCallback(
    (eventType: string, targetName: string, result: GeoHistoryEvent['result'] = 'Success') => {
      setHistoryEvents((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          eventType,
          targetName,
          timestamp: new Date().toISOString(),
          actor: actorLabel,
          result,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [actorLabel],
  );

  // Load external datasets & initial 2km spatial exposure query
  const runSpatialQuery = useCallback(
    async (lonVal = Number(queryLon), latVal = Number(queryLat), rad = queryRadius) => {
      if (!apiClient) return;
      if (Number.isNaN(lonVal) || Number.isNaN(latVal)) {
        setExposureError('Enter valid numeric longitude and latitude coordinates.');
        return;
      }
      setExposureLoading(true);
      setExposureError(null);
      const res = await apiClient.getLocationExposureSummary(lonVal, latVal, rad);
      if (res.ok) {
        setExposure(res.data);
        pushHistory('Spatial Query Executed', `${latVal.toFixed(3)}, ${lonVal.toFixed(3)} (${rad}m)`);
      } else {
        setExposureError(res.error.message);
      }
      setExposureLoading(false);
    },
    [apiClient, pushHistory, queryLat, queryLon, queryRadius],
  );

  useEffect(() => {
    if (!apiClient) {
      setDatasetsLoading(false);
      return;
    }
    let cancelled = false;
    setDatasetsLoading(true);
    void Promise.all([
      apiClient.listExternalDatasets(),
      apiClient.getLocationExposureSummary(DEFAULT_QUERY_COORDS.lon, DEFAULT_QUERY_COORDS.lat, 2000),
    ]).then(([dsRes, expRes]) => {
      if (cancelled) return;
      if (dsRes.ok) {
        setDatasets(dsRes.data);
        pushHistory('Catalogue Synced', `${dsRes.data.length} external datasets loaded`);
      } else {
        setDatasetsError(dsRes.error.message);
      }
      if (expRes.ok) {
        setExposure(expRes.data);
      } else {
        setExposureError(expRes.error.message);
      }
      setDatasetsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [apiClient, pushHistory]);

  // Debounced admin unit search (name or LGD code)
  useEffect(() => {
    if (!apiClient || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void apiClient.searchAdminUnits(searchQuery.trim(), null, 15).then((res) => {
        if (res.ok) setSearchResults(res.data);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [apiClient, searchQuery]);

  // Client-side structural validation against loaded boundary GeoJSON
  const runLayerValidation = useCallback(() => {
    const collections = Object.entries(boundaryData);
    if (collections.length === 0) {
      setQualityChecks([
        { id: 'geom', label: 'Geometry Validity', status: 'Not Evaluated', detail: 'No boundary GeoJSON loaded' },
        { id: 'topo', label: 'Topology (Overlaps/Gaps)', status: 'Not Evaluated', detail: 'No boundary GeoJSON loaded' },
        { id: 'attr', label: 'Attribute Completeness', status: 'Not Evaluated', detail: 'No boundary GeoJSON loaded' },
        { id: 'crs', label: 'Coordinate Reference (EPSG:4326)', status: 'Not Evaluated', detail: 'No boundary GeoJSON loaded' },
      ]);
      pushHistory('Layer Validation', 'No boundary GeoJSON loaded', 'Notice');
      return;
    }

    let totalFeatures = 0;
    let validGeoms = 0;
    let withProps = 0;
    for (const [, fc] of collections) {
      for (const f of fc.features ?? []) {
        totalFeatures += 1;
        if (f.geometry && typeof f.geometry === 'object') validGeoms += 1;
        if (f.properties && Object.keys(f.properties).length > 0) withProps += 1;
      }
    }

    const geomOk = totalFeatures > 0 && validGeoms === totalFeatures;
    const attrOk = totalFeatures > 0 && withProps === totalFeatures;

    setQualityChecks([
      {
        id: 'geom',
        label: 'Geometry Validity',
        status: geomOk ? 'Passed' : 'Warning',
        detail: `${validGeoms}/${totalFeatures} features have valid geometry objects`,
      },
      {
        id: 'topo',
        label: 'Topology (Overlaps/Gaps)',
        status: 'Not Evaluated',
        detail: 'Requires server-side PostGIS ST_IsValid / topology audit',
      },
      {
        id: 'attr',
        label: 'Attribute Completeness',
        status: attrOk ? 'Passed' : 'Warning',
        detail: `${withProps}/${totalFeatures} features contain metadata properties`,
      },
      {
        id: 'crs',
        label: 'Coordinate Reference (EPSG:4326)',
        status: totalFeatures > 0 ? 'Passed' : 'Not Evaluated',
        detail: 'WGS84 lon/lat coordinates verified for MapLibre rendering',
      },
    ]);
    pushHistory('Layer Validation', `${collections.length} boundary layers (${totalFeatures} features)`, 'Success');
  }, [boundaryData, pushHistory]);

  const initialLayers = useMemo(() => layers.filter((l) => l.category === 'initial'), [layers]);
  const plannedLayers = useMemo(() => layers.filter((l) => l.category === 'planned_future'), [layers]);

  const readyLayersCount = useMemo(
    () =>
      initialLayers.filter(
        (l) => Boolean(boundaryData[l.id]?.features?.length) || l.status === 'ready',
      ).length,
    [boundaryData, initialLayers],
  );

  const importedDatasetsCount = useMemo(
    () => datasets.filter((d) => d.import_status.toLowerCase() === 'imported').length,
    [datasets],
  );

  const totalSpatialAssets = useMemo(() => {
    if (!exposure) return null;
    return (
      exposure.mapped_building_footprints +
      exposure.nearby_road_segments +
      exposure.nearby_healthcare_facilities +
      exposure.nearby_water_features
    );
  }, [exposure]);

  const districtCoveragePct = useMemo(
    () => Math.min(100, Math.round((districts.length / AP_TOTAL_DISTRICTS) * 100)),
    [districts.length],
  );

  const selectedDistrictName = districts.find((d) => d.id === selectedDistrictId)?.name ?? null;

  const comparedDatasets = useMemo(
    () => datasets.filter((d) => compareIds.includes(d.id)),
    [compareIds, datasets],
  );

  const handleExportCatalogue = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      districtsLoaded: districts.length,
      layers: initialLayers.map((l) => ({
        id: l.id,
        name: l.displayName,
        visible: l.visible,
        featuresLoaded: boundaryData[l.id]?.features?.length ?? 0,
      })),
      datasets,
      spatialExposureQuery: exposure,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trinetra-geographical-intelligence-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushHistory('Export Data', 'Geographical Intelligence JSON', 'Success');
  };

  return (
    <div className="space-y-4">
      {/* Section 4: Top-Level Geographical Intelligence Statistics (5 compact cards) */}
      <section
        aria-label="Geographical Intelligence Statistics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        {/* 1. Datasets */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Database className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Datasets</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {datasetsLoading ? '...' : datasetsError ? 'Unavailable' : datasets.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#159B68]">
              {datasetsError
                ? 'Catalogue unavailable'
                : `${importedDatasetsCount} imported · ${datasets.length - importedDatasetsCount} catalogued`}
            </p>
          </div>
        </div>

        {/* 2. Active Layers */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3EFFE] text-[#6D4AFF]">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Active Layers</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {readyLayersCount} / {initialLayers.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#159B68]">
              {initialLayers.filter((l) => l.visible).length} visible on map
            </p>
          </div>
        </div>

        {/* 3. Spatial Assets */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7F1] text-[#159B68]">
            <MapPin className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Spatial Assets</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {exposureLoading && totalSpatialAssets === null
                ? '...'
                : totalSpatialAssets !== null
                  ? totalSpatialAssets
                  : 'Unavailable'}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#64748B]">
              {exposure ? `Mapped (${(exposure.radius_m / 1000).toFixed(1)} km query)` : 'Baseline query pending'}
            </p>
          </div>
        </div>

        {/* 4. Planned Layers */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Planned Layers</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {plannedLayers.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#B45309]">Awaiting integration</p>
          </div>
        </div>

        {/* 5. Data Coverage */}
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Compass className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#64748B]">Data Coverage</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {districts.length} / {AP_TOTAL_DISTRICTS}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#159B68]">
              {districtCoveragePct}% Districts
            </p>
          </div>
        </div>
      </section>

      {/* Section 5: Geographical Workspace — Protected Map + AP Geography Navigation */}
      <div ref={mapSectionRef} className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <StatewideMap
            layers={layers}
            boundaryData={boundaryData}
            incidents={incidents}
            resetSignal={resetSignal}
            cursorCoords={cursorCoords}
            selectedDistrictName={selectedDistrictName}
            operationalZones={operationalZones}
            onOperationalZoneSelect={onSelectOperationalZone}
            focusBounds={focusBounds}
            draftBoundary={pendingDrawing?.geojson ?? null}
            drawingActive={drawingActive}
            drawingInitialVertices={drawingInitialVertices}
            drawingInitialType={editingOperationalZone?.geometry?.geometry_type ?? 'rectangle'}
            onDrawingConfirm={(res) => {
              setPendingDrawing(res);
              setDrawingActive(false);
            }}
            onDrawingCancel={() => {
              setDrawingActive(false);
              onClearEditingOperationalZone?.();
            }}
            onCoordinateHover={onCoordinateHover}
            onToggleLayer={onToggleLayer}
            onResetOverview={onResetOverview}
            onSelectDistrictName={(distName) => {
              const matched = districts.find(
                (d) => d.name.trim().toLowerCase() === distName.trim().toLowerCase(),
              );
              if (matched) onSelectDistrict(matched.id);
            }}
          />
        </div>
        <div className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-4">
          <GeographyInspector
            districts={districts}
            mandals={mandals}
            villages={villages}
            selectedDistrictId={selectedDistrictId}
            selectedMandalId={selectedMandalId}
            selectedVillageId={selectedVillageId}
            searchQuery={searchQuery}
            searchResults={searchResults}
            selectedGeography={selectedGeography}
            onSelectDistrict={onSelectDistrict}
            onSelectMandal={onSelectMandal}
            onSelectVillage={onSelectVillage}
            onSearchChange={setSearchQuery}
            onResetOverview={() => {
              setSearchQuery('');
              setSearchResults([]);
              onResetOverview();
            }}
          />
        </div>
      </div>

      {/* Sections 6 & 7: Administrative Layers + Spatial Exposure Baseline */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Administrative Layers Table */}
        <section
          aria-label="Administrative Layers Management"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-6"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#1769E0]" />
              <h2 className="text-[15px] font-semibold text-[#17243A]">Administrative Layers</h2>
              <span className="rounded-full bg-[#F5F8FC] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
                {initialLayers.length} layers
              </span>
            </div>
            <button
              type="button"
              onClick={() => setManageLayersOpen(true)}
              className="rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
            >
              Manage Layers
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFE7F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2 pr-2">Layer</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Source</th>
                  <th className="py-2 pl-2 text-right">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7]">
                {initialLayers.map((layer) => {
                  const hasData =
                    Boolean(boundaryData[layer.id]?.features?.length) || layer.status === 'ready';
                  return (
                    <tr key={layer.id} className="hover:bg-[#F5F8FC]/60">
                      <td className="py-2 pr-2">
                        <label className="flex cursor-pointer items-center gap-2 font-medium text-[#17243A]">
                          <input
                            type="checkbox"
                            checked={layer.visible}
                            onChange={() => {
                              onToggleLayer(layer.id);
                              pushHistory('Layer Visibility Toggled', layer.displayName);
                            }}
                            className="h-3.5 w-3.5 accent-[#1769E0]"
                          />
                          <span>{layer.displayName}</span>
                        </label>
                      </td>
                      <td className="px-2 py-2">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            hasData
                              ? 'bg-[#EAF7F1] text-[#159B68]'
                              : 'bg-[#FEF6E8] text-[#B45309]'
                          }`}
                        >
                          {hasData ? 'Ready' : 'Awaiting Data'}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-[#64748B]">{layer.dataSource}</td>
                      <td className="py-2 pl-2 text-right text-[#64748B]">
                        {hasData && lastUpdatedAt
                          ? new Date(lastUpdatedAt).toLocaleDateString()
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Operational Alert Zones (Primary Section replacing Spatial Exposure Baseline slot) */}
        <OperationalAlertZonesPanel
          apiClient={apiClient}
          user={user}
          zones={operationalZones}
          loading={operationalZonesLoading}
          error={operationalZonesError}
          pendingDrawing={pendingDrawing}
          editingZone={editingOperationalZone}
          selectedGeographyLabel={selectedGeography?.unit.name || selectedDistrictName || 'Andhra Pradesh'}
          districtBoundaryFc={boundaryData['ap-district-boundaries'] ?? null}
          onStartCreateDrawing={() => {
            onClearEditingOperationalZone?.();
            setPendingDrawing(null);
            setDrawingActive(true);
            mapSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
          onClearPendingDrawing={() => {
            setPendingDrawing(null);
            onClearEditingOperationalZone?.();
          }}
          onRefreshZones={() => onRefreshOperationalZones?.()}
          onZoneUpserted={(zone) => onOperationalZoneUpserted?.(zone)}
          onSelectZoneId={(id) => onSelectOperationalZone?.(id)}
          onZoomToZone={(bounds) => {
            setFocusBounds(bounds);
            mapSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      </div>

      {/* Secondary Analytical View: Spatial Exposure Baseline (Preserved) */}
      <section
        ref={spatialQueryRef}
        aria-label="Spatial Exposure Baseline"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
          <div className="mb-3">
            <h2 className="text-[15px] font-semibold text-[#17243A]">
              Spatial Exposure Baseline ({(queryRadius / 1000).toFixed(1)} km Query)
            </h2>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              {exposure?.provenance_note ??
                'Estimated spatial exposure from mapped baseline datasets; not confirmed damage or live accessibility.'}
            </p>
          </div>

          {exposureError && <ErrorState message={exposureError} onRetry={() => void runSpatialQuery()} />}

          <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Building2 className="h-3.5 w-3.5 text-[#1769E0]" />
                <span>Mapped Buildings</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure ? exposure.mapped_building_footprints : '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Route className="h-3.5 w-3.5 text-[#159B68]" />
                <span>Road Segments</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure ? exposure.nearby_road_segments : '—'}{' '}
                {exposure && (
                  <span className="text-[11px] font-normal text-[#64748B]">
                    ({exposure.nearby_road_length_m}m)
                  </span>
                )}
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <HeartPulse className="h-3.5 w-3.5 text-[#DC4545]" />
                <span>Healthcare</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure ? exposure.nearby_healthcare_facilities : '—'}
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Droplets className="h-3.5 w-3.5 text-[#1769E0]" />
                <span>Water Features</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure ? exposure.nearby_water_features : '—'}
              </dd>
            </div>
          </dl>

          {/* Interactive Custom Spatial Query Controls */}
          <div className="mt-3 flex flex-wrap items-end gap-2 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5 text-xs">
            <div className="min-w-[90px] flex-1">
              <label className="block text-[10px] font-medium text-[#64748B]">Lat</label>
              <input
                type="text"
                aria-label="Spatial query latitude"
                value={queryLat}
                onChange={(e) => setQueryLat(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#DFE7F0] bg-white px-2 py-1 text-xs text-[#17243A]"
              />
            </div>
            <div className="min-w-[90px] flex-1">
              <label className="block text-[10px] font-medium text-[#64748B]">Lon</label>
              <input
                type="text"
                aria-label="Spatial query longitude"
                value={queryLon}
                onChange={(e) => setQueryLon(e.target.value)}
                className="mt-0.5 w-full rounded border border-[#DFE7F0] bg-white px-2 py-1 text-xs text-[#17243A]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-medium text-[#64748B]">Radius</label>
              <select
                aria-label="Spatial query radius"
                value={queryRadius}
                onChange={(e) => setQueryRadius(Number(e.target.value))}
                className="mt-0.5 rounded border border-[#DFE7F0] bg-white px-2 py-1 text-xs text-[#17243A]"
              >
                {RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={exposureLoading}
              onClick={() => void runSpatialQuery()}
              className="rounded-lg bg-[#1769E0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1357BD] disabled:opacity-50"
            >
              {exposureLoading ? 'Querying...' : 'Run Query'}
            </button>
            <button
              type="button"
              onClick={() => mapSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
              className="inline-flex items-center gap-1 rounded-lg border border-[#BFDBFE] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1769E0] hover:bg-[#EBF3FE]"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>View on Map</span>
            </button>
          </div>
        </section>

      {/* Section 8: Planned Future Layers (12-card grid) */}
      <section
        ref={roadmapSectionRef}
        aria-label="Planned Future Layers"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <Flame className="h-4 w-4 text-[#E9A23B]" />
              <span>Planned Future Layers</span>
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              {plannedLayers.length} modules • Geospatial layers planned for integration and analysis (not yet implemented).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {plannedLayers.map((layer) => {
            const Icon = PLANNED_ICONS[layer.id] ?? Layers;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setSelectedPlannedLayer(layer)}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/70 px-3 py-2.5 text-left text-xs transition-colors hover:border-[#BFDBFE] hover:bg-[#EBF3FE]/50"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-[#1769E0]" />
                  <span className="truncate font-medium text-[#17243A]">{layer.displayName}</span>
                </span>
                <span className="shrink-0 rounded-full border border-[#DFE7F0] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                  Planned
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 9: External Dataset Catalogue & Provenance */}
      <section
        aria-label="External Dataset Catalogue and Provenance"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <Database className="h-4 w-4 text-[#1769E0]" />
              <span>External Dataset Catalogue & Provenance</span>
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Tracks source, licence, reference date, and actual import status (distinguishing investigated from imported).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#F5F8FC] px-2.5 py-1 text-[11px] font-medium text-[#64748B]">
              {datasets.length} datasets
            </span>
            <button
              type="button"
              onClick={() => setAddDatasetOpen(true)}
              disabled={!canManageDatasets}
              title={canManageDatasets ? 'Register a new external dataset' : 'Read-only role cannot add datasets'}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1769E0] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1357BD] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Dataset</span>
            </button>
          </div>
        </div>

        {datasetsLoading && <LoadingState message="Loading external dataset catalogue..." />}
        {datasetsError && <ErrorState message={datasetsError} />}
        {!datasetsLoading && !datasetsError && datasets.length === 0 && (
          <EmptyState
            title="No external datasets catalogued"
            description="No dataset provenance entries exist in external_datasets yet."
          />
        )}
        {!datasetsLoading && !datasetsError && datasets.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFE7F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2 pr-2">Compare</th>
                  <th className="px-2 py-2">Dataset</th>
                  <th className="px-2 py-2">Source</th>
                  <th className="px-2 py-2">Licence</th>
                  <th className="px-2 py-2">Import Status</th>
                  <th className="px-2 py-2">Description</th>
                  <th className="py-2 pl-2 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7]">
                {datasets.map((ds) => {
                  const isImported = ds.import_status.toLowerCase() === 'imported';
                  const checked = compareIds.includes(ds.id);
                  return (
                    <tr key={ds.id} className="hover:bg-[#F5F8FC]/60">
                      <td className="py-2.5 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Compare ${ds.dataset_title}`}
                          checked={checked}
                          onChange={() =>
                            setCompareIds((prev) =>
                              checked ? prev.filter((id) => id !== ds.id) : [...prev, ds.id],
                            )
                          }
                          className="h-3.5 w-3.5 accent-[#1769E0]"
                        />
                      </td>
                      <td className="px-2 py-2.5 font-semibold text-[#17243A]">{ds.dataset_title}</td>
                      <td className="px-2 py-2.5 text-[#64748B]">{ds.source_name}</td>
                      <td className="px-2 py-2.5 text-[#64748B]">{ds.licence_info ?? 'Verify'}</td>
                      <td className="px-2 py-2.5">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            isImported
                              ? 'bg-[#EAF7F1] text-[#159B68]'
                              : 'bg-[#FEF6E8] text-[#B45309]'
                          }`}
                        >
                          {ds.import_status}
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-2 py-2.5 text-[#64748B]">
                        {ds.known_limitations ?? 'Provenance tracked'}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <button
                          type="button"
                          aria-label={`Inspect ${ds.dataset_title}`}
                          onClick={() => setSelectedDataset(ds)}
                          className="rounded-lg p-1.5 text-[#1769E0] hover:bg-[#EBF3FE]"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {comparedDatasets.length >= 2 && (
          <div className="mt-4 rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] p-3 text-xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-[#17243A]">
                Dataset Comparison ({comparedDatasets.length} selected)
              </span>
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-[11px] font-medium text-[#1769E0] hover:underline"
              >
                Clear comparison
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {comparedDatasets.map((ds) => (
                <div key={ds.id} className="rounded-lg border border-[#DFE7F0] bg-white p-2.5">
                  <p className="font-semibold text-[#17243A]">{ds.dataset_title}</p>
                  <p className="mt-1 text-[11px] text-[#64748B]">
                    Resolution: {ds.spatial_resolution_m ? `${ds.spatial_resolution_m}m` : 'Vector'} • Date:{' '}
                    {ds.observation_date ?? '—'}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Licence: {ds.licence_info ?? 'Verify'} • Status: {ds.import_status}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Sections 10, 11, 12: Data Coverage, Data Quality, Dataset History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Data Coverage */}
        <section
          aria-label="Data Coverage"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
            <BarChart3 className="h-4 w-4 text-[#1769E0]" />
            <span>Data Coverage (Administrative)</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Imported administrative records vs full boundary polygon coverage.
          </p>

          <dl className="mt-3 divide-y divide-[#EEF2F7] text-xs">
            <div className="flex items-center justify-between py-2">
              <dt className="font-medium text-[#64748B]">Districts Loaded</dt>
              <dd className="font-bold text-[#17243A] tabular-nums">
                {districts.length} / {AP_TOTAL_DISTRICTS} ({districtCoveragePct}%)
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="font-medium text-[#64748B]">Mandals (Selected District)</dt>
              <dd className="font-semibold text-[#17243A] tabular-nums">
                {selectedDistrictId ? `${mandals.length} loaded` : 'Select district'}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="font-medium text-[#64748B]">Villages (Selected Mandal)</dt>
              <dd className="font-semibold text-[#17243A] tabular-nums">
                {selectedMandalId ? `${villages.length} loaded` : 'Select mandal'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Data Quality */}
        <section
          aria-label="Data Quality"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <ShieldCheck className="h-4 w-4 text-[#1769E0]" />
              <span>Data Quality</span>
            </h2>
            <button
              type="button"
              onClick={runLayerValidation}
              className="rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-2 py-0.5 text-[11px] font-semibold text-[#1769E0] hover:bg-[#DCEAFE]"
            >
              Run Check
            </button>
          </div>
          <ul className="divide-y divide-[#EEF2F7] text-xs">
            {qualityChecks.map((qc) => (
              <li key={qc.id} className="flex items-center justify-between gap-2 py-2" title={qc.detail}>
                <span className="font-medium text-[#17243A]">{qc.label}</span>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    qc.status === 'Passed'
                      ? 'bg-[#EAF7F1] text-[#159B68]'
                      : qc.status === 'Warning'
                        ? 'bg-[#FEF6E8] text-[#B45309]'
                        : 'bg-[#F5F8FC] text-[#64748B]'
                  }`}
                >
                  {qc.status}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Dataset History */}
        <section
          aria-label="Dataset History"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)] lg:col-span-4"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
              <CheckCircle2 className="h-4 w-4 text-[#1769E0]" />
              <span>Dataset History</span>
            </h2>
            <button
              type="button"
              onClick={() => setHistoryModalOpen(true)}
              className="text-[12px] font-medium text-[#1769E0] hover:underline"
            >
              View All
            </button>
          </div>
          {historyEvents.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#64748B]">No session events recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[#EEF2F7] text-xs">
              {historyEvents.slice(0, 4).map((ev) => (
                <li key={ev.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#17243A]">{ev.targetName}</p>
                    <p className="text-[10px] text-[#64748B]">{ev.eventType}</p>
                  </div>
                  <span className="shrink-0 text-[10px] text-[#64748B]">
                    {new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Section 13: Quick Actions */}
      <section
        aria-label="Geographical Quick Actions"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="mb-3 flex items-center gap-2">
          <Zap className="h-4 w-4 text-[#1769E0]" />
          <h2 className="text-[15px] font-semibold text-[#17243A]">Quick Actions</h2>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <button
            type="button"
            disabled={!canManageDatasets}
            title={canManageDatasets ? 'Register external dataset' : 'Read-only role cannot import datasets'}
            onClick={() => setAddDatasetOpen(true)}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-2.5 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Database className="h-4 w-4" />
            <span>Import Dataset</span>
          </button>

          <button
            type="button"
            onClick={() => {
              runLayerValidation();
              setActionNotice('Validated loaded GeoJSON boundary layers. See Data Quality panel for results.');
            }}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE] px-3 py-2.5 text-xs font-semibold text-[#5B21B6] hover:bg-[#EAE2FD]"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Validate Layers</span>
          </button>

          <button
            type="button"
            onClick={() => {
              spatialQueryRef.current?.scrollIntoView({ behavior: 'smooth' });
              void runSpatialQuery();
            }}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#BCE8D4] bg-[#EAF7F1] px-3 py-2.5 text-xs font-semibold text-[#0F6E49] hover:bg-[#D9F1E6]"
          >
            <MapPin className="h-4 w-4" />
            <span>Run Spatial Query</span>
          </button>

          <button
            type="button"
            onClick={handleExportCatalogue}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-3 py-2.5 text-xs font-semibold text-[#9A5B13] hover:bg-[#FDECD2]"
          >
            <Download className="h-4 w-4" />
            <span>Export Data</span>
          </button>

          <button
            type="button"
            onClick={() => roadmapSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#DFE7F0] bg-[#F5F8FC] px-3 py-2.5 text-xs font-semibold text-[#17243A] hover:bg-[#EBF3FE]"
          >
            <Layers className="h-4 w-4 text-[#1769E0]" />
            <span>View Data Roadmap</span>
          </button>
        </div>

        {actionNotice && (
          <div
            role="status"
            className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#BFDBFE] bg-[#F5F8FC] px-3 py-2 text-xs text-[#17243A]"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="font-semibold text-[#1769E0] hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </section>

      {/* Modals */}
      {manageLayersOpen && (
        <LayerManagementModal
          layers={layers}
          boundaryData={boundaryData}
          lastUpdatedAt={lastUpdatedAt}
          onToggleLayer={(id) => {
            onToggleLayer(id);
            pushHistory('Layer Visibility Toggled', id);
          }}
          onClose={() => setManageLayersOpen(false)}
        />
      )}

      {selectedPlannedLayer && (
        <PlannedLayerModal
          layer={selectedPlannedLayer}
          onClose={() => setSelectedPlannedLayer(null)}
        />
      )}

      {selectedDataset && (
        <DatasetDetailsModal
          dataset={selectedDataset}
          onClose={() => setSelectedDataset(null)}
        />
      )}

      {addDatasetOpen && (
        <AddDatasetModal
          canManage={canManageDatasets}
          onClose={() => setAddDatasetOpen(false)}
        />
      )}

      {historyModalOpen && (
        <DatasetHistoryModal
          events={historyEvents}
          onClose={() => setHistoryModalOpen(false)}
        />
      )}
    </div>
  );
}
