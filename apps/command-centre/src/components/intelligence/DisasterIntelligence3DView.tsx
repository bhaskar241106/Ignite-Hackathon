'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Columns2,
  Eye,
  Globe2,
  Layers,
  MapPin,
  Minimize2,
  Satellite,
  SlidersHorizontal,
  Target,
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
import { INITIAL_AND_PLANNED_LAYERS, type GisLayerDefinition } from '../../gis/layerRegistry';
import { FusionPanel } from '../fusion/FusionPanel';
import { useFusionAssessment, type FusionZone } from '../fusion/useFusionAssessment';
import { TrinetraMap } from '../TrinetraMap';
import { Hero3DGisView, type FlyTo3DTarget } from './Hero3DGisView';

type ComparisonMode =
  | 'before_during'
  | 'during_after'
  | 'before_after'
  | 'year_to_year'
  | 'month_to_month'
  | 'seasonal_baseline';

type VisualMode = 'side_by_side' | 'swipe' | 'change_detection' | 'flood_extent';
type IntelligenceSpaceMode = 'fusion' | 'satellite';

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

export function DisasterIntelligence3DView({
  apiClient,
  districtBoundaryFc,
  fusionState: externalFusionState,
}: {
  apiClient: TrinetraApiClient | null;
  districts?: AdminUnitRecord[];
  districtBoundaryFc?: GeoJsonFeatureCollection | undefined;
  fusionState?: ReturnType<typeof useFusionAssessment>;
}) {
  const internalFusionState = useFusionAssessment();
  const fusionState = externalFusionState ?? internalFusionState;

  const [spaceMode, setSpaceMode] = useState<IntelligenceSpaceMode>('fusion');
  const [show3DView, setShow3DView] = useState(false);
  const [globeZone, setGlobeZone] = useState<FusionZone | null>(null);

  // Satellite comparison studio state (backed by Supabase satellite catalog)
  const [missionFilter, setMissionFilter] = useState<'ALL' | 'Sentinel-1' | 'Sentinel-2'>('ALL');
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>('before_during');
  const initializedComparison = useRef(false);
  const [visualMode, setVisualMode] = useState<VisualMode>('side_by_side');
  const [swipePercent, setSwipePercent] = useState<number>(50);

  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [floodExtents, setFloodExtents] = useState<FloodExtentResultRecord[]>([]);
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

  const activeZoneForGlobe = globeZone ?? fusionState.selectedZone;
  const pending3DTarget = useMemo<FlyTo3DTarget>(() => {
    if (activeZoneForGlobe) {
      return {
        id: activeZoneForGlobe.zone_id,
        name: `${activeZoneForGlobe.mandal_name} (rankScore ${activeZoneForGlobe.rank_score.toFixed(3)})`,
        kind: 'incident',
        lat: activeZoneForGlobe.centroid.lat,
        lng: activeZoneForGlobe.centroid.lon,
        altitude: 24000,
        districtName: activeZoneForGlobe.district_name,
        description: activeZoneForGlobe.explanation,
      };
    }
    return {
      id: 'visakhapatnam-district',
      name: 'Visakhapatnam District',
      kind: 'incident',
      lat: 17.6868,
      lng: 83.2185,
      altitude: 35000,
      districtName: 'Visakhapatnam',
      description: 'Visakhapatnam LGD District 520 (8 mandals)',
    };
  }, [activeZoneForGlobe]);

  const buildMapBoundaryData = useCallback(
    (sceneFilter?: SatelliteProductRecord | null): Record<string, GeoJsonFeatureCollection> => {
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
    },
    [products, districtBoundaryFc, floodExtents, showS1Footprints, showS2Footprints, showFloodPolygons],
  );

  const boundaryData = buildMapBoundaryData();
  const boundaryDataA = buildMapBoundaryData(activeSceneA);
  const boundaryDataB = buildMapBoundaryData(activeSceneB);

  useEffect(() => {
    if (!apiClient) return;
    let cancelled = false;
    void Promise.all([
      loadSatelliteProducts(apiClient, missionFilter === 'ALL' ? undefined : missionFilter),
      apiClient.listSatelliteProcessingRuns({ limit: 20 }) as Promise<{ ok: boolean; data?: SatelliteProcessingRunRecord[] }>,
      apiClient.listFloodExtentResults({ limit: 20 }),
      apiClient.listWaterChangeResults({ limit: 20 }) as Promise<{ ok: boolean; data?: WaterChangeResultRecord[] }>,
    ])
      .then(([prodRes, , floodRes]) => {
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
        }
        if (floodRes.ok) setFloodExtents(floodRes.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiClient, missionFilter]);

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
          {[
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
          ].map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <select
          aria-label={`${title} max cloud cover`}
          value={filter.maxCloudPct}
          onChange={(e) => setFilter({ ...filter, maxCloudPct: Number(e.target.value), selectedId: '' })}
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
          No suitable satellite observation found in Supabase catalog for this filter.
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
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full flex-col space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#17243A]">
            <Target className="h-4.5 w-4.5 text-[#FA500F]" />
            <span>Multimodal Disaster Intelligence & Response Prioritisation</span>
          </h2>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Real GPU ONNX damage-spotter + HumAID TF-IDF LogReg + Visakhapatnam LGD/WorldPop fusion alongside 3D GIS & Sentinel comparison.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-black/15 bg-[#FAF5EB] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setSpaceMode('fusion');
                setShow3DView(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                spaceMode === 'fusion' && !show3DView
                  ? 'bg-[#FFE47A] text-[#111111] shadow-[1px_1px_0_#111111]'
                  : 'text-[#514F4B] hover:text-[#111111]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Fusion Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSpaceMode('satellite');
                setShow3DView(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                spaceMode === 'satellite' && !show3DView
                  ? 'bg-[#FFE47A] text-[#111111] shadow-[1px_1px_0_#111111]'
                  : 'text-[#514F4B] hover:text-[#111111]'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              <span>Satellite Comparison</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShow3DView((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition ${
              show3DView
                ? 'bg-[#111111] text-[#FFD02F]'
                : 'border border-black/20 bg-white text-[#111111] hover:bg-[#FFE47A]'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            <span>{show3DView ? 'Exit 3D Globe' : 'Cesium 3D Globe'}</span>
          </button>
        </div>
      </div>

      {show3DView ? (
        <div className="relative min-h-[560px] flex-1">
          <Hero3DGisView
            mode="state"
            pendingFlyTo={pending3DTarget}
            incidents={[]}
            isNetworkOnline={true}
            className="h-full"
          />
          <div className="absolute right-4 bottom-4 left-4 flex justify-center">
            <button
              type="button"
              onClick={() => setShow3DView(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-black/20 bg-white/95 px-4 py-2 text-sm font-semibold text-[#111111] shadow-lg backdrop-blur hover:bg-[#FFE47A]"
            >
              <Minimize2 className="h-4 w-4" />
              Return to Multimodal Fusion Workspace
            </button>
          </div>
        </div>
      ) : spaceMode === 'fusion' ? (
        <FusionPanel
          fusionState={fusionState}
          onFlyTo3DGlobe={(zone) => {
            setGlobeZone(zone);
            setShow3DView(true);
          }}
        />
      ) : (
        <div className="space-y-4">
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
                  aria-label="Filter by satellite mission"
                  value={missionFilter}
                  onChange={(e) => setMissionFilter(e.target.value as 'ALL' | 'Sentinel-1' | 'Sentinel-2')}
                  className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[12px] text-[#17243A]"
                >
                  <option value="ALL">All Missions</option>
                  <option value="Sentinel-1">Sentinel-1 (SAR)</option>
                  <option value="Sentinel-2">Sentinel-2 (Optical)</option>
                </select>
                <select
                  aria-label="Comparison mode"
                  value={comparisonMode}
                  onChange={(e) => setComparisonMode(e.target.value as ComparisonMode)}
                  className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[12px] font-medium text-[#17243A]"
                >
                  {COMPARISON_MODES.map((m) => (
                    <option key={m.id} value={m.id} disabled={m.id === 'year_to_year' && availableYears.length < 2}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'side_by_side', label: 'Side-by-Side', icon: <Columns2 className="h-3 w-3" /> },
                      { id: 'swipe', label: 'Swipe Slider', icon: <SlidersHorizontal className="h-3 w-3" /> },
                      { id: 'flood_extent', label: 'Flood Extent', icon: <Eye className="h-3 w-3" /> },
                    ] as const
                  ).map((vm) => {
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
                        {vm.icon}
                        <span>{vm.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {renderObsSelector('Observation A (Baseline / Pre-Event)', 'bg-[#1769E0]', obsA, setObsA, scenesA, activeSceneA)}
              {renderObsSelector('Observation B (Comparison / Post-Event)', 'bg-[#159B68]', obsB, setObsB, scenesB, activeSceneB)}
            </div>

            {(activeSceneA?.mission === 'Sentinel-2' && (activeSceneA.cloud_cover_pct ?? 0) > 30) ||
            (activeSceneB?.mission === 'Sentinel-2' && (activeSceneB.cloud_cover_pct ?? 0) > 30) ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF6E8] px-3 py-2 text-[12px] text-[#92400E]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E9A23B]" />
                <span>
                  <strong>Evidence Quality Advisory:</strong> Selected optical Sentinel-2 scene exceeds 30% cloud cover.
                </span>
              </div>
            ) : null}
          </section>

          <div className="overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE7F0] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1769E0]" />
                <span className="font-semibold text-[#17243A]">
                  Satellite Footprints & Candidate Flood Extent (Visakhapatnam Focus)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#17243A]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS1Footprints} onChange={(e) => setShowS1Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-1
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS2Footprints} onChange={(e) => setShowS2Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-2
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showFloodPolygons} onChange={(e) => setShowFloodPolygons(e.target.checked)} className="accent-[#1769E0]" />
                  Candidate Inundation
                </label>
              </div>
            </div>

            {visualMode === 'side_by_side' ? (
              <div className="grid h-[420px] grid-cols-1 divide-y divide-[#DFE7F0] md:grid-cols-2 md:divide-x md:divide-y-0">
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryDataA}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryDataB}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
              </div>
            ) : visualMode === 'swipe' ? (
              <div className="relative h-[420px] w-full overflow-hidden">
                <div className="absolute inset-0">
                  <TrinetraMap
                    layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                    boundaryData={boundaryDataB}
                    selectedDistrictName="Visakhapatnam"
                    flyToOnMarkerClick={false}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - swipePercent}% 0 0)` }}
                >
                  <TrinetraMap
                    layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                    boundaryData={boundaryDataA}
                    selectedDistrictName="Visakhapatnam"
                    flyToOnMarkerClick={false}
                  />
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
              <div className="h-[420px]">
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryData}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default DisasterIntelligence3DView;
