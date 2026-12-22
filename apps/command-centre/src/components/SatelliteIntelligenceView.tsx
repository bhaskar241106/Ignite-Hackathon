import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Columns2,
  Download,
  Eye,
  Layers,
  MapPin,
  Satellite,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AdminUnitRecord,
  FloodExtentResultRecord,
  GeoJsonFeatureCollection,
  SatelliteProcessingRunRecord,
  SatelliteProductRecord,
  TrinetraApiClient,
  WaterChangeResultRecord,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import { INITIAL_AND_PLANNED_LAYERS, type GisLayerDefinition } from '../gis/layerRegistry';
import { TrinetraMap } from './TrinetraMap';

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
}: {
  apiClient: TrinetraApiClient | null;
  districts?: AdminUnitRecord[];
  districtBoundaryFc?: GeoJsonFeatureCollection | undefined;
}) {
  const [missionFilter, setMissionFilter] = useState<'ALL' | 'Sentinel-1' | 'Sentinel-2'>('ALL');
  const [selectedDistrictName, setSelectedDistrictName] = useState<string>('');
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>('before_during');
  const initializedComparison = useRef(false);
  const [visualMode, setVisualMode] = useState<VisualMode>('side_by_side');
  const [swipePercent, setSwipePercent] = useState<number>(50);

  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [runs, setRuns] = useState<SatelliteProcessingRunRecord[]>([]);
  const [floodExtents, setFloodExtents] = useState<FloodExtentResultRecord[]>([]);
  const [waterChanges, setWaterChanges] = useState<WaterChangeResultRecord[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<SatelliteProductRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const buildMapBoundaryData = (sceneFilter?: SatelliteProductRecord | null): Record<string, GeoJsonFeatureCollection> => {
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

  const handleExportCsv = () => {
    const header = 'product_identifier,mission,product_type,acquisition_time,cloud_cover_pct,spatial_resolution_m,source_name,status';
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
    downloadBlob('trinetra-satellite-catalogue.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8;');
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
    downloadBlob('trinetra-flood-extents.geojson', JSON.stringify(fc, null, 2), 'application/geo+json');
  };

  const renderObsSelector = (
    title: string,
    badgeColor: string,
    filter: ObservationFilter,
    setFilter: (next: ObservationFilter) => void,
    scenes: SatelliteProductRecord[],
    activeScene: SatelliteProductRecord | null,
  ) => (
    <div className="rounded-xl border border-[#DFE7F0] bg-[#F5F8FC]/60 p-3.5 text-xs">
      <div className="mb-2.5 flex items-center justify-between">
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
            setFilter({ ...filter, mission: e.target.value as ObservationFilter['mission'], selectedId: '' })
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
        <div className="mt-2.5 rounded-lg border border-[#FCD34D] bg-[#FEF6E8] px-3 py-2 text-[11px] text-[#92400E]">
          No suitable satellite observation found for this period. Select another acquisition date.
        </div>
      ) : (
        <div className="mt-2.5 space-y-2">
          <select
            aria-label={`${title} scene`}
            value={activeScene?.id ?? ''}
            onChange={(e) => setFilter({ ...filter, selectedId: e.target.value })}
            className="w-full rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#17243A]"
          >
            {scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {new Date(s.acquisition_time).toISOString().slice(0, 10)} • {s.mission} ({s.product_type}) —{' '}
                {s.product_identifier}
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
                {activeScene.cloud_cover_pct != null ? `${activeScene.cloud_cover_pct}%` : 'N/A (SAR)'}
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
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#17243A]">
            <Satellite className="h-4.5 w-4.5 text-[#1769E0]" />
            <span>Satellite Intelligence (Sentinel-1 SAR & Sentinel-2 Optical)</span>
          </h2>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Observations show actual acquisition dates and candidate water masks—never presented as live imagery or confirmed building damage.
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
            onChange={(e) => setMissionFilter(e.target.value as 'ALL' | 'Sentinel-1' | 'Sentinel-2')}
            className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[12px] text-[#17243A]"
          >
            <option value="ALL">All Missions</option>
            <option value="Sentinel-1">Sentinel-1 (SAR)</option>
            <option value="Sentinel-2">Sentinel-2 (Optical)</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#1769E0]" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportGeoJson}
            disabled={floodExtents.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-[#159B68]" />
            <span>GeoJSON</span>
          </button>
        </div>
      </div>

      {/* Date-to-Date Comparison Studio */}
      <section
        aria-label="Satellite Date-to-Date Comparison Studio"
        className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-[#1769E0]" />
            <h3 className="text-[15px] font-semibold text-[#17243A]">
              Comparison Studio (Date-to-Date Satellite Engine)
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
                      active
                        ? 'bg-[#1769E0] text-white'
                        : 'text-[#64748B] hover:text-[#17243A]'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{vm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {renderObsSelector(
            'Observation A (Baseline / Pre-Event)',
            'bg-[#1769E0]',
            obsA,
            setObsA,
            scenesA,
            activeSceneA,
          )}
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
              <strong>Evidence Disagreement / Quality Advisory:</strong> Selected optical Sentinel-2 scene exceeds 30% cloud cover. Cross-check with Sentinel-1 SAR or verified field reports before confirming inundation.
            </span>
          </div>
        )}
      </section>

      {/* Main Map + Inspector Workspace */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE7F0] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1769E0]" />
                <span className="font-semibold text-[#17243A]">
                  {visualMode === 'side_by_side'
                    ? 'Synchronized Side-by-Side Comparison'
                    : visualMode === 'swipe'
                      ? 'Interactive Swipe Comparison'
                      : 'Satellite Footprints & Candidate Flood Extent'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#17243A]">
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
            </div>
            {visualMode === 'side_by_side' ? (
              <div className="grid h-[400px] grid-cols-1 divide-y divide-[#DFE7F0] md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="relative h-full">
                  <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BFDBFE] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
                    Obs A: {activeSceneA ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10) : 'No scene'}
                  </div>
                  <TrinetraMap
                    layers={SATELLITE_MAP_LAYERS}
                    boundaryData={boundaryDataA}
                    selectedDistrictName={selectedDistrictName || null}
                    flyToOnMarkerClick={false}
                  />
                </div>
                <div className="relative h-full">
                  <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BCE8D4] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
                    Obs B: {activeSceneB ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10) : 'No scene'}
                  </div>
                  <TrinetraMap
                    layers={SATELLITE_MAP_LAYERS}
                    boundaryData={boundaryDataB}
                    selectedDistrictName={selectedDistrictName || null}
                    flyToOnMarkerClick={false}
                  />
                </div>
              </div>
            ) : visualMode === 'swipe' ? (
              <div className="relative h-[400px] w-full overflow-hidden">
                <div className="absolute inset-0">
                  <TrinetraMap
                    layers={SATELLITE_MAP_LAYERS}
                    boundaryData={boundaryDataB}
                    selectedDistrictName={selectedDistrictName || null}
                    flyToOnMarkerClick={false}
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
                    flyToOnMarkerClick={false}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#1769E0]"
                  style={{ left: `${swipePercent}%` }}
                />
                <div className="pointer-events-none absolute top-2 left-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
                  Obs A: {activeSceneA ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10) : 'None'}
                </div>
                <div className="pointer-events-none absolute top-2 right-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
                  Obs B: {activeSceneB ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10) : 'None'}
                </div>
                <div className="absolute inset-x-0 bottom-3 z-30 flex justify-center px-6">
                  <div className="flex w-full max-w-md items-center gap-3 rounded-full border border-[#DFE7F0] bg-white/95 px-4 py-1.5 shadow-md">
                    <span className="text-[11px] font-semibold text-[#1769E0]">A</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={swipePercent}
                      onChange={(e) => setSwipePercent(Number(e.target.value))}
                      aria-label="Comparison swipe slider"
                      className="w-full accent-[#1769E0]"
                    />
                    <span className="text-[11px] font-semibold text-[#159B68]">B</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[400px]">
                <TrinetraMap
                  layers={SATELLITE_MAP_LAYERS}
                  boundaryData={boundaryData}
                  selectedDistrictName={selectedDistrictName || null}
                  flyToOnMarkerClick={false}
                />
              </div>
            )}
          </div>

          {/* Satellite Observation Catalogue */}
          <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 text-xs shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#17243A]">
                <Calendar className="h-4 w-4 text-[#1769E0]" />
                <span>Satellite Observation Catalogue (Chronological)</span>
              </h3>
              <span className="text-[11px] text-[#64748B]">{products.length} acquisitions</span>
            </div>
            {loading && <LoadingState message="Loading satellite products..." />}
            {error && <ErrorState message={error} />}
            {!loading && !error && products.length === 0 && (
              <EmptyState
                title="No satellite products catalogued"
                description="No Sentinel-1 or Sentinel-2 products have been discovered or processed in satellite_products yet."
              />
            )}
            {!loading && !error && products.length > 0 && (
              <ul className="divide-y divide-[#DFE7F0]">
                {products.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(p)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#F5F8FC] ${
                        selectedProduct?.id === p.id ? 'bg-[#EBF3FE]' : ''
                      }`}
                    >
                      <div>
                        <p className="font-medium text-[#17243A]">{p.product_identifier}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {p.mission} ({p.product_type}) • Acquired:{' '}
                          {new Date(p.acquisition_time).toLocaleString()}
                          {p.cloud_cover_pct != null ? ` • Cloud: ${p.cloud_cover_pct}%` : ''}
                        </p>
                      </div>
                      <StatusBadge status={p.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right Inspector & Processing Column */}
        <aside className="space-y-4 text-xs xl:col-span-4">
          <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <h3 className="text-[14px] font-semibold text-[#17243A]">Observation Inspector</h3>
            {!selectedProduct ? (
              <div className="mt-2.5">
                <EmptyState
                  title="No observation selected"
                  description="Select a Sentinel-1 or Sentinel-2 product to inspect acquisition metadata, cloud cover, and processing status."
                />
              </div>
            ) : (
              <dl className="mt-3 space-y-2 text-[12px]">
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Mission</dt>
                  <dd className="font-medium text-[#17243A]">{selectedProduct.mission}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Acquisition Date</dt>
                  <dd className="font-medium text-[#17243A]">
                    {new Date(selectedProduct.acquisition_time).toLocaleString()}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Source</dt>
                  <dd className="font-medium text-[#17243A]">{selectedProduct.source_name}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Resolution</dt>
                  <dd className="font-medium text-[#17243A]">
                    {selectedProduct.spatial_resolution_m
                      ? `${selectedProduct.spatial_resolution_m} m`
                      : 'N/A'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Cloud Coverage</dt>
                  <dd className="font-medium text-[#17243A]">
                    {selectedProduct.cloud_cover_pct != null
                      ? `${selectedProduct.cloud_cover_pct}%`
                      : 'N/A (SAR)'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Status</dt>
                  <dd className="font-semibold text-[#1769E0] uppercase">{selectedProduct.status}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <h3 className="text-[14px] font-semibold text-[#17243A]">
              Processing Runs ({runs.length}) & Flood Summaries ({floodExtents.length})
            </h3>
            {runs.length === 0 && waterChanges.length === 0 ? (
              <p className="mt-2 text-[12px] text-[#64748B]">
                No satellite flood-processing runs have been executed yet. Raster tile rendering requires COG/tile server configuration.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2 text-[11px]">
                {floodExtents.map((f) => (
                  <li key={f.id} className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
                    <p className="font-semibold text-[#17243A]">
                      {f.water_class.replace(/_/g, ' ')} — {f.area_sq_km} sq km
                    </p>
                    <p className="text-[#64748B]">
                      Observed: {new Date(f.observation_date).toLocaleDateString()}
                    </p>
                  </li>
                ))}
                {waterChanges.map((wc) => (
                  <li key={wc.id} className="rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] p-2.5">
                    <p className="font-semibold text-[#17243A]">
                      {new Date(wc.pre_date).toLocaleDateString()} →{' '}
                      {new Date(wc.post_date).toLocaleDateString()}
                    </p>
                    <p className="text-[#64748B]">
                      New inundation: {wc.newly_inundated_area_sq_km} sq km • Receded:{' '}
                      {wc.receded_area_sq_km} sq km • Persistent: {wc.persistent_water_area_sq_km} sq km
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
