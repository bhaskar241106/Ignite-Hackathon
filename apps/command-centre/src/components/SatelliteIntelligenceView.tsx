import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Columns2,
  Crop,
  Database,
  Download,
  Eye,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Satellite,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AdminUnitRecord,
  AuthenticatedUserContext,
  FloodExtentResultRecord,
  GeoJsonFeatureCollection,
  OperationalZoneRecord,
  SatelliteProcessingRunRecord,
  SatelliteProductRecord,
  TrinetraApiClient,
  WaterChangeResultRecord,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import { INITIAL_AND_PLANNED_LAYERS, type GisLayerDefinition } from '../gis/layerRegistry';
import type { NavRouteId } from '../navigation/routes';
import { TrinetraMap } from './TrinetraMap';
import {
  AcquisitionTimelinePanel,
  ChangeDetectionPanel,
  FloodExtentIntelligencePanel,
  ObservationInspectorPanel,
  ProcessingAndFloodSummariesPanel,
  SatelliteQuickActionsPanel,
} from './satellite/SatellitePanels';

type ComparisonMode =
  | 'before_during'
  | 'during_after'
  | 'before_after'
  | 'year_to_year'
  | 'month_to_month'
  | 'seasonal_baseline';

type VisualMode = 'side_by_side' | 'swipe' | 'change_detection' | 'flood_extent';

interface ObservationFilter {
  mission: 'ALL' | 'Sentinel-1' | 'Sentinel-2';
  year: string;
  month: string;
  maxCloudPct: number;
  selectedId: string;
}

const COMPARISON_MODES: Array<{ id: ComparisonMode; label: string }> = [
  { id: 'before_during', label: 'Before vs During Disaster' },
  { id: 'during_after', label: 'During vs After Disaster' },
  { id: 'before_after', label: 'Before vs After Disaster' },
  { id: 'year_to_year', label: 'Year-to-Year' },
  { id: 'month_to_month', label: 'Month-to-Month' },
  { id: 'seasonal_baseline', label: 'Seasonal Baseline' },
];

const SATELLITE_MAP_LAYERS: GisLayerDefinition[] = [
  ...INITIAL_AND_PLANNED_LAYERS.filter((layer) => layer.category === 'initial'),
  {
    id: 'satellite-s1-footprints',
    displayName: 'Sentinel-1 Product Footprints',
    dataSource: 'Copernicus Data Space Ecosystem product metadata',
    visible: true,
    layerType: 'line',
    category: 'initial',
    status: 'ready',
    style: { color: '#1769E0', opacity: 0.85, lineWidth: 2 },
  },
  {
    id: 'satellite-s2-footprints',
    displayName: 'Sentinel-2 Product Footprints',
    dataSource: 'Copernicus Data Space Ecosystem product metadata',
    visible: true,
    layerType: 'line',
    category: 'initial',
    status: 'ready',
    style: { color: '#159B68', opacity: 0.85, lineWidth: 2 },
  },
  {
    id: 'satellite-flood-extents',
    displayName: 'Candidate Flood Extents',
    dataSource: 'TRINETRA satellite processing results',
    visible: true,
    layerType: 'fill',
    category: 'initial',
    status: 'ready',
    style: { color: '#2563eb', opacity: 0.45 },
  },
];

const MONTHS = [
  { value: 'ALL', label: 'All Months' },
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function filterScenes(
  products: SatelliteProductRecord[],
  filter: ObservationFilter,
): SatelliteProductRecord[] {
  return products.filter((p) => {
    if (filter.mission !== 'ALL' && p.mission !== filter.mission) return false;
    const dt = new Date(p.acquisition_time);
    const yyyy = String(dt.getUTCFullYear());
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    if (filter.year !== 'ALL' && yyyy !== filter.year) return false;
    if (filter.month !== 'ALL' && mm !== filter.month) return false;
    if (
      p.mission === 'Sentinel-2' &&
      p.cloud_cover_pct != null &&
      p.cloud_cover_pct > filter.maxCloudPct
    ) {
      return false;
    }
    return true;
  });
}

async function loadSatelliteProducts(
  apiClient: TrinetraApiClient,
  mission?: 'Sentinel-1' | 'Sentinel-2',
): Promise<{ data: SatelliteProductRecord[] } | { error: string }> {
  const products: SatelliteProductRecord[] = [];
  let offset = 0;

  while (true) {
    const response = await apiClient.listSatelliteProducts({
      limit: 100,
      offset,
      ...(mission ? { mission } : {}),
    });
    if (!response.ok) return { error: response.error.message };

    products.push(...response.data);
    if (response.data.length < 100) return { data: products };
    offset += response.data.length;
  }
}

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SatelliteIntelligenceView({
  apiClient,
  districts = [],
  districtBoundaryFc,
  user,
  onNavigateRoute,
  operationalZones = [],
  onSelectOperationalZone,
}: {
  apiClient: TrinetraApiClient | null;
  districts?: AdminUnitRecord[];
  districtBoundaryFc?: GeoJsonFeatureCollection | undefined;
  user?: AuthenticatedUserContext | undefined;
  onNavigateRoute?: ((route: NavRouteId) => void) | undefined;
  operationalZones?: OperationalZoneRecord[] | undefined;
  onSelectOperationalZone?: ((zoneId: string) => void) | undefined;
}) {
  const comparisonRef = useRef<HTMLElement>(null);

  const [missionFilter, setMissionFilter] = useState<'ALL' | 'Sentinel-1' | 'Sentinel-2'>('ALL');
  const [selectedDistrictName, setSelectedDistrictName] = useState<string>('');
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>('before_during');
  const initializedComparison = useRef(false);
  const [visualMode, setVisualMode] = useState<VisualMode>('side_by_side');
  const [swipePercent, setSwipePercent] = useState<number>(50);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [cropBounds, setCropBounds] = useState<[number, number, number, number] | null>(null);
  const [resetSignal, setResetSignal] = useState(0);

  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [runs, setRuns] = useState<SatelliteProcessingRunRecord[]>([]);
  const [floodExtents, setFloodExtents] = useState<FloodExtentResultRecord[]>([]);
  const [waterChanges, setWaterChanges] = useState<WaterChangeResultRecord[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<SatelliteProductRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [serviceNotice, setServiceNotice] = useState<string | null>(null);

  const [showS1Footprints, setShowS1Footprints] = useState(true);
  const [showS2Footprints, setShowS2Footprints] = useState(true);
  const [showFloodPolygons, setShowFloodPolygons] = useState(true);

  const [obsA, setObsA] = useState<ObservationFilter>({
    mission: 'ALL',
    year: 'ALL',
    month: 'ALL',
    maxCloudPct: 60,
    selectedId: '',
  });
  const [obsB, setObsB] = useState<ObservationFilter>({
    mission: 'ALL',
    year: 'ALL',
    month: 'ALL',
    maxCloudPct: 60,
    selectedId: '',
  });

  useEffect(() => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    let cancelled = false;
    void Promise.all([
      loadSatelliteProducts(apiClient, missionFilter === 'ALL' ? undefined : missionFilter),
      apiClient.listSatelliteProcessingRuns({ limit: 20 }),
      apiClient.listFloodExtentResults({ limit: 20 }),
      apiClient.listWaterChangeResults({ limit: 20 }),
    ]).then(([prodRes, runRes, floodRes, wcRes]) => {
      if (cancelled) return;
      if ('data' in prodRes) {
        setProducts(prodRes.data);
        const years = Array.from(
          new Set(prodRes.data.map((p) => String(new Date(p.acquisition_time).getUTCFullYear()))),
        ).sort((a, b) => Number(b) - Number(a));
        const currentYear = years[0] ?? 'ALL';
        const previousYear = years[1] ?? 'ALL';
        if (!initializedComparison.current) {
          setComparisonMode(years.length >= 2 ? 'year_to_year' : 'before_during');
          initializedComparison.current = true;
        }
        setObsA((prev) => {
          const year = prev.year === 'ALL' && years.length >= 2 ? previousYear : prev.year;
          const selected = filterScenes(prodRes.data, { ...prev, year, selectedId: '' })[0];
          return { ...prev, year, selectedId: selected?.id ?? '' };
        });
        setObsB((prev) => {
          const year = prev.year === 'ALL' && years.length >= 2 ? currentYear : prev.year;
          const selected = filterScenes(prodRes.data, { ...prev, year, selectedId: '' })[0];
          return { ...prev, year, selectedId: selected?.id ?? '' };
        });
        setSelectedProduct((prev) =>
          prev && prodRes.data.some((product) => product.id === prev.id)
            ? prev
            : prodRes.data[0] ?? null,
        );
      } else {
        setError(prodRes.error);
        setProducts([]);
        setSelectedProduct(null);
      }

      if (runRes.ok) setRuns(runRes.data);
      if (floodRes.ok) setFloodExtents(floodRes.data);
      if (wcRes.ok) setWaterChanges(wcRes.data);
      setLastUpdatedAt(new Date().toISOString());
      setLoading(false);
    }).catch((loadError: unknown) => {
      if (!cancelled) {
        setError(loadError instanceof Error ? loadError.message : 'Unable to load satellite data.');
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [apiClient, missionFilter]);

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const p of products) {
      years.add(String(new Date(p.acquisition_time).getUTCFullYear()));
    }
    return Array.from(years).sort().reverse();
  }, [products]);

  const scenesA = useMemo(() => filterScenes(products, obsA), [products, obsA]);
  const scenesB = useMemo(() => filterScenes(products, obsB), [products, obsB]);

  const activeSceneA = useMemo(
    () => scenesA.find((p) => p.id === obsA.selectedId) ?? scenesA[0] ?? null,
    [scenesA, obsA.selectedId],
  );
  const activeSceneB = useMemo(
    () => scenesB.find((p) => p.id === obsB.selectedId) ?? scenesB[0] ?? null,
    [scenesB, obsB.selectedId],
  );

  const buildMapBoundaryData = (
    sceneFilter?: SatelliteProductRecord | null,
  ): Record<string, GeoJsonFeatureCollection> => {
    const targetProducts = sceneFilter ? [sceneFilter] : products;
    return {
      'ap-state-boundary': { type: 'FeatureCollection', features: [] },
      'ap-district-boundaries': districtBoundaryFc ?? { type: 'FeatureCollection', features: [] },
      'satellite-s1-footprints': {
        type: 'FeatureCollection',
        features: showS1Footprints
          ? targetProducts
              .filter((p) => p.mission === 'Sentinel-1' && p.footprint)
              .map((p) => ({
                type: 'Feature' as const,
                id: p.id,
                geometry: p.footprint as unknown as Record<string, unknown>,
                properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
              }))
          : [],
      },
      'satellite-s2-footprints': {
        type: 'FeatureCollection',
        features: showS2Footprints
          ? targetProducts
              .filter((p) => p.mission === 'Sentinel-2' && p.footprint)
              .map((p) => ({
                type: 'Feature' as const,
                id: p.id,
                geometry: p.footprint as unknown as Record<string, unknown>,
                properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
              }))
          : [],
      },
      'satellite-flood-extents': {
        type: 'FeatureCollection',
        features: showFloodPolygons
          ? floodExtents
              .filter((f) => !sceneFilter || f.product_id === sceneFilter.id)
              .map((f) => ({
                type: 'Feature' as const,
                id: f.id,
                geometry: f.geom as unknown as Record<string, unknown>,
                properties: {
                  id: f.id,
                  water_class: f.water_class,
                  area_sq_km: f.area_sq_km,
                  observation_date: f.observation_date,
                },
              }))
          : [],
      },
    };
  };

  const boundaryData = buildMapBoundaryData();
  const boundaryDataA = buildMapBoundaryData(activeSceneA);
  const boundaryDataB = buildMapBoundaryData(activeSceneB);

  const hasCloudWarning =
    (activeSceneA?.mission === 'Sentinel-2' && (activeSceneA.cloud_cover_pct ?? 0) > 30) ||
    (activeSceneB?.mission === 'Sentinel-2' && (activeSceneB.cloud_cover_pct ?? 0) > 30);

  const completedRunsCount = useMemo(
    () => runs.filter((r) => r.status === 'completed').length,
    [runs],
  );
  const processedProductsCount = floodExtents.length + waterChanges.length;
  const canRunProcessing = user ? user.primaryRole !== 'observer' : false;

  const handleExportCsv = () => {
    const header =
      'product_identifier,mission,product_type,acquisition_time,cloud_cover_pct,spatial_resolution_m,source_name,status';
    const rows = products.map((p) =>
      [
        p.product_identifier,
        p.mission,
        p.product_type,
        p.acquisition_time,
        p.cloud_cover_pct ?? '',
        p.spatial_resolution_m ?? '',
        `"${(p.source_name ?? '').replace(/"/g, '""')}"`,
        p.status,
      ].join(','),
    );
    downloadBlob(
      'trinetra-satellite-catalogue.csv',
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8;',
    );
  };

  const handleExportGeoJson = () => {
    const fc: GeoJsonFeatureCollection = {
      type: 'FeatureCollection',
      features: floodExtents.map((f) => ({
        type: 'Feature',
        id: f.id,
        geometry: f.geom as unknown as Record<string, unknown>,
        properties: {
          water_class: f.water_class,
          area_sq_km: f.area_sq_km,
          observation_date: f.observation_date,
        },
      })),
    };
    downloadBlob(
      'trinetra-flood-extents.geojson',
      JSON.stringify(fc, null, 2),
      'application/geo+json',
    );
  };

  const renderObsSelector = (
    title: string,
    badgeColor: string,
    filter: ObservationFilter,
    setFilter: (next: ObservationFilter) => void,
    scenes: SatelliteProductRecord[],
    activeScene: SatelliteProductRecord | null,
  ) => (
    <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/60 p-3 text-xs">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-2 font-semibold text-[#17243A]">
          <span className={`h-2.5 w-2.5 rounded-full ${badgeColor}`} />
          {title}
        </span>
        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
          {scenes.length} scenes
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <select
          aria-label={`${title} mission`}
          value={filter.mission}
          onChange={(e) =>
            setFilter({
              ...filter,
              mission: e.target.value as ObservationFilter['mission'],
              selectedId: '',
            })
          }
          className="rounded-lg border border-[#DFE7F0] bg-white px-2 py-1.5 text-[11px] text-[#17243A]"
        >
          <option value="ALL">All Sensors</option>
          <option value="Sentinel-1">Sentinel-1 (SAR)</option>
          <option value="Sentinel-2">Sentinel-2 (Optical)</option>
        </select>

        <select
          aria-label={`${title} year`}
          value={filter.year}
          onChange={(e) => setFilter({ ...filter, year: e.target.value, selectedId: '' })}
          className="rounded-lg border border-[#DFE7F0] bg-white px-2 py-1.5 text-[11px] text-[#17243A]"
        >
          <option value="ALL">All Years</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          aria-label={`${title} month`}
          value={filter.month}
          onChange={(e) => setFilter({ ...filter, month: e.target.value, selectedId: '' })}
          className="rounded-lg border border-[#DFE7F0] bg-white px-2 py-1.5 text-[11px] text-[#17243A]"
        >
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label={`${title} max cloud cover`}
          value={filter.maxCloudPct}
          onChange={(e) =>
            setFilter({ ...filter, maxCloudPct: Number(e.target.value), selectedId: '' })
          }
          className="rounded-lg border border-[#DFE7F0] bg-white px-2 py-1.5 text-[11px] text-[#17243A]"
        >
          <option value={100}>Cloud ≤ 100%</option>
          <option value={60}>Cloud ≤ 60%</option>
          <option value={30}>Cloud ≤ 30%</option>
          <option value={15}>Cloud ≤ 15%</option>
        </select>
      </div>

      {scenes.length === 0 ? (
        <div className="mt-2 rounded-lg border border-[#FCD34D] bg-[#FEF6E8] px-3 py-1.5 text-[11px] text-[#92400E]">
          No suitable satellite observation found for this period.
        </div>
      ) : (
        <div className="mt-2 space-y-1.5">
          <select
            aria-label={`${title} scene`}
            value={activeScene?.id ?? ''}
            onChange={(e) => setFilter({ ...filter, selectedId: e.target.value })}
            className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#17243A]"
          >
            {scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {new Date(s.acquisition_time).toISOString().slice(0, 10)} • {s.mission} (
                {s.product_type}) — {s.product_identifier}
              </option>
            ))}
          </select>

          {activeScene && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
              <span>
                <strong className="text-[#17243A]">Acquired:</strong>{' '}
                {new Date(activeScene.acquisition_time).toLocaleString()}
              </span>
              <span>
                <strong className="text-[#17243A]">Cloud:</strong>{' '}
                {activeScene.cloud_cover_pct != null
                  ? `${activeScene.cloud_cover_pct}%`
                  : 'N/A (SAR)'}
              </span>
              <span>
                <strong className="text-[#17243A]">Res:</strong>{' '}
                {activeScene.spatial_resolution_m ? `${activeScene.spatial_resolution_m}m` : 'N/A'}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Section 4: Top-Level Satellite Statistics (5 compact cards) */}
      <section
        aria-label="Satellite Intelligence Statistics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF3FE] text-[#1769E0]">
            <Satellite className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Satellite Observations</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : products.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#64748B]">This Period</p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F3EFFE] text-[#6D4AFF]">
            <Layers className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Processed Products</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : processedProductsCount}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#64748B]">Change / Flood / Mask</p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F5F8FC] text-[#1769E0]">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Processing Runs</p>
            <p className="mt-1 text-[24px] leading-none font-bold text-[#17243A] tabular-nums">
              {loading ? '...' : runs.length}
            </p>
            <p className="mt-1.5 truncate text-[11px] text-[#64748B]">
              Completed: {completedRunsCount}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EAF7F1] text-[#159B68]">
            <MapPin className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">AOI Coverage</p>
            <p className="mt-1 truncate text-[16px] leading-tight font-bold text-[#17243A]">
              {selectedDistrictName || 'Andhra Pradesh'}
            </p>
            <p className="mt-1.5 truncate text-[11px] font-medium text-[#159B68]">
              {selectedDistrictName ? 'District Level' : 'State Level'}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[#DFE7F0] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FEF6E8] text-[#E9A23B]">
            <Calendar className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[#64748B]">Last Update</p>
            <p className="mt-1 truncate text-[14px] leading-tight font-bold text-[#17243A]">
              {lastUpdatedAt
                ? new Date(lastUpdatedAt).toLocaleString(undefined, {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'Syncing...'}
            </p>
            <p className="mt-1.5 truncate text-[11px] font-medium text-[#159B68]">
              {error ? 'Feed Error' : loading ? 'Loading...' : 'System Ready'}
            </p>
          </div>
        </div>
      </section>

      {/* Section 5: Satellite Observation Selection Header + Observation A & B */}
      <section
        aria-label="Satellite Observation Selection"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#17243A]">
              <Satellite className="h-4.5 w-4.5 text-[#1769E0]" />
              <span>Satellite Intelligence (Sentinel-1 SAR & Sentinel-2 Optical)</span>
            </h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Compare multi-temporal satellite observations, detect changes, and analyse candidate flood extent for Andhra Pradesh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {districts.length > 0 && (
              <select
                aria-label="Filter comparison by district"
                value={selectedDistrictName}
                onChange={(e) => setSelectedDistrictName(e.target.value)}
                className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[12px] text-[#17243A]"
              >
                <option value="">All Andhra Pradesh</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Filter by satellite mission"
              value={missionFilter}
              onChange={(e) =>
                setMissionFilter(e.target.value as 'ALL' | 'Sentinel-1' | 'Sentinel-2')
              }
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[12px] text-[#17243A]"
            >
              <option value="ALL">All Missions</option>
              <option value="Sentinel-1">Sentinel-1 (SAR)</option>
              <option value="Sentinel-2">Sentinel-2 (Optical)</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setServiceNotice(
                  'Sentinel-1 SAR (GRD) and Sentinel-2 L2A (NDWI/MNDWI) documentation is maintained in docs/DATA_SOURCES.md.',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#1769E0]" />
              <span>Documentation</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateRoute?.('geographical-intelligence')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC]"
            >
              <Database className="h-3.5 w-3.5 text-[#1769E0]" />
              <span>Data Sources</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-[1fr_auto_1fr]">
          {renderObsSelector(
            'Observation A (Baseline / Pre-Event)',
            'bg-[#1769E0]',
            obsA,
            setObsA,
            scenesA,
            activeSceneA,
          )}

          <button
            type="button"
            aria-label="Swap Observation A and Observation B"
            onClick={() => {
              const prevA = obsA;
              setObsA(obsB);
              setObsB(prevA);
            }}
            className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] text-[#64748B] hover:bg-[#EBF3FE] hover:text-[#1769E0]"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          {renderObsSelector(
            'Observation B (Comparison / Post-Event)',
            'bg-[#159B68]',
            obsB,
            setObsB,
            scenesB,
            activeSceneB,
          )}
        </div>

        {hasCloudWarning && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF6E8] px-3 py-2 text-[12px] text-[#92400E]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E9A23B]" />
            <span>
              <strong>Evidence Disagreement / Quality Advisory:</strong> Selected optical Sentinel-2
              scene exceeds 30% cloud cover. Cross-check with Sentinel-1 SAR or verified field
              reports before confirming inundation.
            </span>
          </div>
        )}
      </section>

      {/* Sections 6 & 7: Comparison Studio (Full-width primary workspace with untouched TrinetraMap instances) */}
      <section
        ref={comparisonRef}
        aria-label="Comparison Studio Synchronized Satellite View"
        className={
          isFullscreen
            ? 'fixed inset-4 z-50 flex flex-col overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-2xl'
            : 'overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]'
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE7F0] px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#1769E0]" />
            <h3 className="text-[15px] font-semibold text-[#17243A]">
              Comparison Studio (Synchronized Satellite View)
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Comparison mode"
              value={comparisonMode}
              onChange={(e) => {
                const mode = e.target.value as ComparisonMode;
                setComparisonMode(mode);
                if (mode === 'year_to_year' && availableYears.length >= 2) {
                  const previousYear = availableYears[1]!;
                  const currentYear = availableYears[0]!;
                  setObsA((prev) => {
                    const selected = filterScenes(products, {
                      ...prev,
                      year: previousYear,
                      selectedId: '',
                    })[0];
                    return { ...prev, year: previousYear, selectedId: selected?.id ?? '' };
                  });
                  setObsB((prev) => {
                    const selected = filterScenes(products, {
                      ...prev,
                      year: currentYear,
                      selectedId: '',
                    })[0];
                    return { ...prev, year: currentYear, selectedId: selected?.id ?? '' };
                  });
                }
              }}
              className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[12px] font-medium text-[#17243A]"
            >
              {COMPARISON_MODES.map((m) => (
                <option
                  key={m.id}
                  value={m.id}
                  disabled={m.id === 'year_to_year' && availableYears.length < 2}
                >
                  {m.label}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5 text-[11px]">
              {(
                [
                  { id: 'side_by_side', label: 'Side-by-Side', icon: Columns2 },
                  { id: 'swipe', label: 'Swipe Slider', icon: SlidersHorizontal },
                  { id: 'change_detection', label: 'Change Detection', icon: Layers },
                  { id: 'flood_extent', label: 'Flood Extent', icon: Eye },
                ] as const
              ).map((vm) => {
                const Icon = vm.icon;
                const active = visualMode === vm.id;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setVisualMode(vm.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                      active ? 'bg-[#1769E0] text-white' : 'text-[#64748B] hover:text-[#17243A]'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{vm.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCropMode((m) => !m)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                cropMode
                  ? 'border-[#1769E0] bg-[#1769E0] text-white'
                  : 'border-[#DFE7F0] bg-[#F5F8FC] text-[#17243A] hover:bg-[#EBF3FE]'
              }`}
              title="Drag a crop rectangle on the left map to zoom & sync both sides"
            >
              <Crop className="h-3.5 w-3.5" />
              <span>{cropMode ? 'Drawing Crop (Drag Left Map)' : 'Crop AOI'}</span>
            </button>
            {cropBounds && (
              <button
                type="button"
                onClick={() => {
                  setCropBounds(null);
                  setCropMode(false);
                  setResetSignal((s) => s + 1);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#64748B] hover:text-[#17243A]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Crop</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] bg-[#F5F8FC]/60 px-4 py-2 text-[11px] text-[#17243A]">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showS1Footprints}
                onChange={(e) => setShowS1Footprints(e.target.checked)}
                className="accent-[#1769E0]"
              />
              Sentinel-1
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showS2Footprints}
                onChange={(e) => setShowS2Footprints(e.target.checked)}
                className="accent-[#1769E0]"
              />
              Sentinel-2
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={showFloodPolygons}
                onChange={(e) => setShowFloodPolygons(e.target.checked)}
                className="accent-[#1769E0]"
              />
              Candidate Inundation
            </label>
          </div>
          <span className="text-[#64748B]">
            AOI: <strong className="text-[#17243A]">{selectedDistrictName || 'Andhra Pradesh'}</strong>
          </span>
        </div>

        {/* Protected TrinetraMap instances — container height/width expanded without touching map code */}
        {visualMode === 'side_by_side' ? (
          <div
            className={`grid grid-cols-1 divide-y divide-[#DFE7F0] md:grid-cols-2 md:divide-x md:divide-y-0 ${
              isFullscreen ? 'flex-1' : 'h-[480px] lg:h-[540px]'
            }`}
          >
            <div className="relative h-full">
              <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BFDBFE] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
                Obs A:{' '}
                {activeSceneA
                  ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10)
                  : 'No scene'}
              </div>
              <TrinetraMap
                layers={SATELLITE_MAP_LAYERS}
                boundaryData={boundaryDataA}
                selectedDistrictName={selectedDistrictName || null}
                resetSignal={resetSignal}
                flyToOnMarkerClick={false}
                focusBounds={cropBounds}
                operationalZones={operationalZones}
                onOperationalZoneSelect={onSelectOperationalZone}
                cropMode={cropMode}
                onCropBoundsSelect={(bounds) => {
                  setCropBounds(bounds);
                  setCropMode(false);
                }}
              />
            </div>
            <div className="relative h-full">
              <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BCE8D4] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
                Obs B:{' '}
                {activeSceneB
                  ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10)
                  : 'No scene'}
              </div>
              <TrinetraMap
                layers={SATELLITE_MAP_LAYERS}
                boundaryData={boundaryDataB}
                selectedDistrictName={selectedDistrictName || null}
                resetSignal={resetSignal}
                flyToOnMarkerClick={false}
                focusBounds={cropBounds}
                operationalZones={operationalZones}
                onOperationalZoneSelect={onSelectOperationalZone}
              />
            </div>
          </div>
        ) : visualMode === 'swipe' ? (
          <div
            className={`relative w-full overflow-hidden ${
              isFullscreen ? 'flex-1' : 'h-[480px] lg:h-[540px]'
            }`}
          >
            <div className="absolute inset-0">
              <TrinetraMap
                layers={SATELLITE_MAP_LAYERS}
                boundaryData={boundaryDataB}
                selectedDistrictName={selectedDistrictName || null}
                resetSignal={resetSignal}
                flyToOnMarkerClick={false}
                focusBounds={cropBounds}
                operationalZones={operationalZones}
                onOperationalZoneSelect={onSelectOperationalZone}
              />
            </div>
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - swipePercent}% 0 0)` }}
            >
              <TrinetraMap
                layers={SATELLITE_MAP_LAYERS}
                boundaryData={boundaryDataA}
                selectedDistrictName={selectedDistrictName || null}
                resetSignal={resetSignal}
                flyToOnMarkerClick={false}
                focusBounds={cropBounds}
                operationalZones={operationalZones}
                onOperationalZoneSelect={onSelectOperationalZone}
              />
            </div>
            <div
              className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#1769E0]"
              style={{ left: `${swipePercent}%` }}
            />
            <div className="pointer-events-none absolute top-2 left-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
              Obs A:{' '}
              {activeSceneA
                ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10)
                : 'None'}
            </div>
            <div className="pointer-events-none absolute top-2 right-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
              Obs B:{' '}
              {activeSceneB
                ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10)
                : 'None'}
            </div>
            <div className="absolute inset-x-4 bottom-3 z-20 flex items-center gap-3 rounded-lg border border-[#DFE7F0] bg-white/95 px-3 py-1.5 text-[11px] text-[#17243A] shadow-sm">
              <span>Swipe A / B</span>
              <input
                type="range"
                aria-label="Swipe comparison slider"
                min={0}
                max={100}
                value={swipePercent}
                onChange={(e) => setSwipePercent(Number(e.target.value))}
                className="flex-1 accent-[#1769E0]"
              />
              <span className="tabular-nums">{swipePercent}%</span>
            </div>
          </div>
        ) : (
          <div className={isFullscreen ? 'flex-1' : 'h-[480px] lg:h-[540px]'}>
            <TrinetraMap
              layers={SATELLITE_MAP_LAYERS}
              boundaryData={boundaryData}
              selectedDistrictName={selectedDistrictName || null}
              resetSignal={resetSignal}
              flyToOnMarkerClick={false}
              focusBounds={cropBounds}
              operationalZones={operationalZones}
              onOperationalZoneSelect={onSelectOperationalZone}
              cropMode={cropMode}
              onCropBoundsSelect={(bounds) => {
                setCropBounds(bounds);
                setCropMode(false);
              }}
            />
          </div>
        )}

        {/* Synchronized View Footer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DFE7F0] bg-[#F5F8FC]/60 px-4 py-2 text-[11px] text-[#64748B]">
          <span>
            <strong className="text-[#17243A]">Synchronized View:</strong> Observation A and
            Observation B share AOI boundaries and reset controls.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 font-medium text-[#17243A] hover:bg-[#EBF3FE]"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-[#1769E0]" />
                  <span>Exit Full Screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-[#1769E0]" />
                  <span>Full Screen</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setResetSignal((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 font-medium text-[#17243A] hover:bg-[#EBF3FE]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#1769E0]" />
              <span>Reset View</span>
            </button>
          </div>
        </div>
      </section>

      {serviceNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-4 py-2.5 text-xs text-[#17243A]"
        >
          <span>{serviceNotice}</span>
          <button
            type="button"
            onClick={() => setServiceNotice(null)}
            className="shrink-0 font-semibold text-[#1769E0] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sections 8 & 9: Observation Inspector + Change Detection Analysis */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ObservationInspectorPanel
          selectedProduct={selectedProduct}
          runsCount={runs.length}
          selectedDistrictName={selectedDistrictName}
        />
        <ChangeDetectionPanel
          waterChanges={waterChanges}
          activeSceneA={activeSceneA}
          activeSceneB={activeSceneB}
          canRunProcessing={canRunProcessing}
          onRequestNotice={setServiceNotice}
        />
      </div>

      {/* Section 10: Flood Extent Intelligence */}
      <FloodExtentIntelligencePanel
        floodExtents={floodExtents}
        runs={runs}
        canRunProcessing={canRunProcessing}
        onRequestNotice={setServiceNotice}
      />

      {/* Sections 11 & 12: Satellite Observation Catalogue + Processing Runs & Flood Summaries */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section
          aria-label="Satellite Observation Catalogue"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-7"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
                <Calendar className="h-4 w-4 text-[#1769E0]" />
                <span>Satellite Observation Catalogue (Chronological)</span>
              </h3>
              <p className="mt-0.5 text-[12px] text-[#64748B]">
                All available Sentinel-1 / Sentinel-2 acquisitions for the selected region.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[#64748B]">{products.length} acquisitions</span>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={products.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#17243A] hover:bg-[#F5F8FC] disabled:opacity-50"
              >
                <Download className="h-3 w-3 text-[#1769E0]" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportGeoJson}
                disabled={floodExtents.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#17243A] hover:bg-[#F5F8FC] disabled:opacity-50"
              >
                <Download className="h-3 w-3 text-[#159B68]" />
                <span>GeoJSON</span>
              </button>
            </div>
          </div>

          {loading && <LoadingState message="Loading satellite products..." />}
          {error && <ErrorState message={error} />}
          {!loading && !error && products.length === 0 && (
            <EmptyState
              title="No satellite products found"
              description="No Sentinel-1 or Sentinel-2 products have been discovered or processed yet."
            />
          )}
          {!loading && !error && products.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DFE7F0] text-[10px] font-semibold text-[#64748B] uppercase tracking-wider">
                    <th className="pb-2 pr-4">Product ID</th>
                    <th className="pb-2 pr-4">Mission</th>
                    <th className="pb-2 pr-4">Type</th>
                    <th className="pb-2 pr-4">Acquired (UTC)</th>
                    <th className="pb-2 pr-4">Cloud %</th>
                    <th className="pb-2 pr-4">Resolution</th>
                    <th className="pb-2 pr-4">Source</th>
                    <th className="pb-2 pr-4">
                      <StatusBadge status="discovered" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr
                      key={product.id}
                      className="border-b border-[#EEF2F7] hover:bg-[#F5F8FC] cursor-pointer"
                      onClick={() => setSelectedProduct(product)}
                    >
                      <td className="py-2 pr-4 font-mono text-[#17243A] truncate max-w-[200px]">
                        {product.product_identifier}
                      </td>
                      <td className="py-2 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            product.mission === 'Sentinel-1'
                              ? 'bg-[#EBF3FE] text-[#1769E0]'
                              : 'bg-[#ECFDF5] text-[#159B68]'
                          }`}
                        >
                          {product.mission}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-[#64748B]">{product.product_type}</td>
                      <td className="py-2 pr-4 text-[#64748B]">
                        {new Date(product.acquisition_time).toLocaleString()}
                      </td>
                      <td className="py-2 pr-4 text-[#64748B]">
                        {product.cloud_cover_pct != null ? `${product.cloud_cover_pct}%` : 'N/A (SAR)'}
                      </td>
                      <td className="py-2 pr-4 text-[#64748B]">
                        {product.spatial_resolution_m ? `${product.spatial_resolution_m}m` : 'N/A'}
                      </td>
                      <td className="py-2 pr-4 text-[#64748B] truncate max-w-[120px]">
                        {product.source_name}
                      </td>
                      <td className="py-2 pr-4">
                        <StatusBadge status={product.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section
          aria-label="Processing Runs & Flood Summaries"
          className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)] xl:col-span-5"
        >
          <ProcessingAndFloodSummariesPanel
            runs={runs}
            floodExtents={floodExtents}
            waterChanges={waterChanges}
          />
        </section>
      </div>

      {/* Section 13: Quick Actions */}
      <SatelliteQuickActionsPanel
        canRunProcessing={canRunProcessing}
        hasProducts={products.length > 0}
        onRunProcessingNotice={() => setServiceNotice('Flood analysis execution requires connecting the Sentinel-1/2 processing pipeline (backend/services/satellite) trigger API to @trinetra/api-client.')}
        onFocusComparison={() => setIsFullscreen(true)}
        onExportAnalysis={() => { handleExportCsv(); handleExportGeoJson(); }}
      />

      {/* Section 14: Acquisition Timeline */}
      <AcquisitionTimelinePanel
        products={products}
        onSelectProduct={setSelectedProduct}
      />
    </div>
  );
}

export default SatelliteIntelligenceView;