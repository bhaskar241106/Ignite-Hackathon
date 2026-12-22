import { useEffect, useMemo, useRef, useState } from 'react';
import type maplibregl from 'maplibre-gl';
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  Database,
  FileCheck2,
  Globe2,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { ErrorState, LoadingState } from '@trinetra/shared-ui';
import { hasWebGLSupport } from '../TrinetraMap';
import { FusionControls } from './FusionControls';
import { RankedZones } from './RankedZones';
import { ZoneEvidence } from './ZoneEvidence';
import {
  useFusionAssessment,
  type FusionZone,
  type ModalityKey,
} from './useFusionAssessment';

export interface FusionPanelProps {
  /** Optional shared hook state if parent coordinates across tabs/maps */
  fusionState?: ReturnType<typeof useFusionAssessment>;
  /** Optional callback to jump to the app's existing Cesium 3D globe at a mandal centroid */
  onFlyTo3DGlobe?: (zone: FusionZone) => void;
  /** Compact mode hides the outer hero header when embedded as a secondary section */
  compact?: boolean;
}

type FusionTab = 'workspace' | 'ablation' | 'audit';

function zoneFillColor(z: FusionZone): string {
  if (z.disagreement.flagged) return '#E10500';
  if (z.rank_score >= 0.45) return '#FA500F';
  if (z.rank_score >= 0.28) return '#FFAF00';
  return '#1C4E36';
}

function projectRingToSvg(
  zones: FusionZone[],
  width: number,
  height: number,
  padding: number,
): Array<{ zone: FusionZone; paths: string[]; cx: number; cy: number }> {
  const allPts: Array<[number, number]> = [];
  const extractPolys = (geom: { type: string; coordinates: unknown }): Array<Array<[number, number]>> => {
    const polys: Array<Array<[number, number]>> = [];
    if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      const outer = geom.coordinates[0] as Array<[number, number]> | undefined;
      if (outer) polys.push(outer);
    } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
      for (const poly of geom.coordinates as Array<Array<Array<[number, number]>>>) {
        if (poly[0]) polys.push(poly[0]);
      }
    }
    return polys;
  };

  for (const z of zones) {
    for (const ring of extractPolys(z.geometry)) {
      for (const pt of ring) allPts.push(pt);
    }
  }
  if (allPts.length === 0) return [];

  const minLon = Math.min(...allPts.map((p) => p[0]));
  const maxLon = Math.max(...allPts.map((p) => p[0]));
  const minLat = Math.min(...allPts.map((p) => p[1]));
  const maxLat = Math.max(...allPts.map((p) => p[1]));
  const spanLon = Math.max(1e-6, maxLon - minLon);
  const spanLat = Math.max(1e-6, maxLat - minLat);
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;

  const proj = (lon: number, lat: number): [number, number] => {
    const x = padding + ((lon - minLon) / spanLon) * innerW;
    // Slight isometric tilt on Y for 2.5D extrusion clarity
    const y = padding + ((maxLat - lat) / spanLat) * innerH * 0.85 + 18;
    return [x, y];
  };

  return zones.map((zone) => {
    const polys = extractPolys(zone.geometry);
    const paths = polys.map((ring) =>
      ring
        .map((pt, idx) => {
          const [x, y] = proj(pt[0], pt[1]);
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ') + ' Z',
    );
    const [cx, cy] = proj(zone.centroid.lon, zone.centroid.lat);
    return { zone, paths, cx, cy };
  });
}

function ExtrudedZoneMap({
  zones,
  selectedZoneId,
  onSelectZone,
  onFlyTo3DGlobe,
}: {
  zones: FusionZone[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
  onFlyTo3DGlobe?: (zone: FusionZone) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [webgl] = useState<boolean>(() => hasWebGLSupport());
  const [mapReady, setMapReady] = useState(false);

  const selectedZone = zones.find((z) => z.zone_id === selectedZoneId) ?? zones[0] ?? null;

  const geojsonFc = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: zones.map((z) => ({
        type: 'Feature' as const,
        id: z.zone_id,
        geometry: z.geometry,
        properties: {
          zone_id: z.zone_id,
          mandal_name: z.mandal_name,
          rank: z.rank,
          rank_score: z.rank_score,
          height_m: Math.max(400, Math.round(z.rank_score * 5500)),
          fill_color: zoneFillColor(z),
          is_selected: z.zone_id === selectedZoneId,
        },
      })),
    }),
    [zones, selectedZoneId],
  );

  useEffect(() => {
    if (!webgl || !containerRef.current) return;
    let cancelled = false;
    let map: maplibregl.Map | null = null;

    void import('maplibre-gl').then((mod) => {
      if (cancelled || !containerRef.current) return;
      const ml = mod.default ?? (mod as unknown as typeof maplibregl);
      try {
        map = new ml.Map({
          container: containerRef.current,
          style: {
            version: 8,
            sources: {
              osm: {
                type: 'raster',
                tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                tileSize: 256,
                attribution: '© OpenStreetMap contributors',
              },
            },
            layers: [{ id: 'osm-base', type: 'raster', source: 'osm' }],
          },
          center: [83.24, 17.78],
          zoom: 9.7,
          pitch: 48,
          bearing: -18,
        });
        map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'top-right');
        map.on('load', () => {
          if (cancelled || !map) return;
          map.addSource('fusion-mandals', {
            type: 'geojson',
            data: geojsonFc as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0],
          });
          map.addLayer({
            id: 'fusion-mandals-extrusion',
            type: 'fill-extrusion',
            source: 'fusion-mandals',
            paint: {
              'fill-extrusion-color': ['get', 'fill_color'],
              'fill-extrusion-height': ['get', 'height_m'],
              'fill-extrusion-base': 0,
              'fill-extrusion-opacity': 0.82,
            },
          });
          map.addLayer({
            id: 'fusion-mandals-outline',
            type: 'line',
            source: 'fusion-mandals',
            paint: {
              'line-color': ['case', ['get', 'is_selected'], '#FFD02F', '#111111'],
              'line-width': ['case', ['get', 'is_selected'], 3, 1.2],
            },
          });
          map.on('click', 'fusion-mandals-extrusion', (e) => {
            const zid = e.features?.[0]?.properties?.zone_id as string | undefined;
            if (zid) onSelectZone(zid);
          });
          map.on('mouseenter', 'fusion-mandals-extrusion', () => {
            if (map) map.getCanvas().style.cursor = 'pointer';
          });
          map.on('mouseleave', 'fusion-mandals-extrusion', () => {
            if (map) map.getCanvas().style.cursor = '';
          });
          setMapReady(true);
        });
        mapRef.current = map;
      } catch {
        setMapReady(false);
      }
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webgl]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('fusion-mandals') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(geojsonFc as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0]);
    }
  }, [geojsonFc, mapReady]);

  const svgShapes = useMemo(() => projectRingToSvg(zones, 680, 290, 28), [zones]);

  return (
    <section
      aria-label="3D Extruded Visakhapatnam Mandal Risk View"
      className="overflow-hidden rounded-xl border border-black/15 bg-white shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/15 bg-[#FAF5EB] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <Box className="h-4 w-4 text-[#FA500F]" />
          <span className="font-display text-[14px] font-bold text-[#111111]">
            Interactive 3D Extruded Visakhapatnam Mandals (LGD dist_lgd=520)
          </span>
          <span className="rounded border border-black/15 bg-white px-2 py-0.5 font-mono text-[10px] text-[#514F4B]">
            Height ∝ rankScore
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#514F4B]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#E10500]" /> VERIFY FIRST
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#514F4B]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#FA500F]" /> High (&ge;0.45)
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#514F4B]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#FFAF00]" /> Moderate
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#514F4B]">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#1C4E36]" /> Low
          </span>
          {onFlyTo3DGlobe && selectedZone && (
            <button
              type="button"
              onClick={() => onFlyTo3DGlobe(selectedZone)}
              className="inline-flex items-center gap-1 rounded border border-[#111111] bg-[#FFE47A] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#111111] hover:bg-[#FFD02F]"
            >
              <Globe2 className="h-3 w-3" />
              <span>Open in 3D Globe</span>
            </button>
          )}
        </div>
      </div>

      {webgl ? (
        <div className="relative h-[320px] w-full">
          <div ref={containerRef} className="h-full w-full" data-testid="fusion-extruded-map" />
          {selectedZone && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-lg border border-black/20 bg-[#FAF5EB]/95 px-3 py-2 text-[11px] shadow">
              <p className="font-display font-bold text-[#111111]">
                #{selectedZone.rank} {selectedZone.mandal_name}
              </p>
              <p className="font-mono text-[10px] text-[#514F4B]">
                rankScore {selectedZone.rank_score.toFixed(3)} • Pop {Math.round(selectedZone.population_2020).toLocaleString()} • {selectedZone.disagreement.status}
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="relative bg-[#F2EBD9]/50 p-3" data-testid="fusion-extruded-svg">
          <svg viewBox="0 0 680 310" className="h-[280px] w-full">
            {svgShapes.map(({ zone, paths, cx, cy }) => {
              const liftPx = Math.round(zone.rank_score * 32) + 4;
              const color = zoneFillColor(zone);
              const isSelected = zone.zone_id === selectedZoneId;
              return (
                <g
                  key={zone.zone_id}
                  onClick={() => onSelectZone(zone.zone_id)}
                  className="cursor-pointer"
                  role="button"
                  aria-label={`Select ${zone.mandal_name}`}
                >
                  {/* Base extrusion shadow */}
                  <g transform="translate(0, 4)" opacity={0.28}>
                    {paths.map((d, i) => (
                      <path key={i} d={d} fill="#111111" />
                    ))}
                  </g>
                  {/* Extruded elevated face */}
                  <g transform={`translate(0, ${-liftPx})`}>
                    {paths.map((d, i) => (
                      <path
                        key={i}
                        d={d}
                        fill={color}
                        fillOpacity={isSelected ? 0.92 : 0.72}
                        stroke={isSelected ? '#FFD02F' : '#111111'}
                        strokeWidth={isSelected ? 2.6 : 1.1}
                      />
                    ))}
                    <circle cx={cx} cy={cy} r={isSelected ? 4.5 : 3} fill="#111111" stroke="#FAF5EB" strokeWidth={1.2} />
                    <text
                      x={cx}
                      y={cy - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="700"
                      fill="#111111"
                      stroke="#FAF5EB"
                      strokeWidth="2.5"
                      paintOrder="stroke"
                    >
                      #{zone.rank} {zone.mandal_name.replace('Visakhapatnam ', 'VSP ')} ({zone.rank_score.toFixed(2)})
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}

export function FusionPanel({
  fusionState,
  onFlyTo3DGlobe,
  compact = false,
}: FusionPanelProps) {
  const internalState = useFusionAssessment();
  const state = fusionState ?? internalState;
  const [activeTab, setActiveTab] = useState<FusionTab>('workspace');

  const handleWeightChange = (modality: ModalityKey, value: number) => {
    state.setWeights((prev) => ({ ...prev, [modality]: value }));
  };

  const handleToggleModality = (modality: ModalityKey) => {
    state.setEnabled((prev) => {
      const next = { ...prev, [modality]: !prev[modality] };
      if (!next.imagery && !next.text && !next.context) return prev;
      return next;
    });
  };

  if (state.loading && !state.ranking) {
    return <LoadingState message="Loading GPU-computed multimodal fusion ranking..." />;
  }

  if (state.error && !state.ranking) {
    return (
      <ErrorState
        title="TRINETRA Fusion Service Unavailable"
        message={state.error}
        onRetry={() => void state.refreshRanking()}
      />
    );
  }

  const zones = state.ranking?.zones ?? [];

  return (
    <div className="space-y-4">
      {!compact && (
        <section className="rounded-xl border border-black/15 bg-white p-4 shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/15 bg-[#FFE47A] text-[#111111]">
                <Cpu className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-[16px] font-bold text-[#111111]">
                  Multimodal Evidence Fusion Engine (Visakhapatnam District · 8 LGD Mandals)
                </h2>
                <p className="mt-0.5 text-[12px] text-[#514F4B]">
                  Fuses pretrained <span className="font-mono">damage-spotter</span> ONNX (CUDA GPU), HumAID TF-IDF Logistic Regression, and LGD + WorldPop 2020 context.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              {state.audit?.gpu_device && (
                <span className="rounded border border-black/15 bg-[#E3EFE8] px-2.5 py-1 font-semibold text-[#1C4E36]">
                  GPU: {state.audit.gpu_device}
                </span>
              )}
              <span className="rounded border border-[#FFAF00]/60 bg-[#FFE47A]/60 px-2.5 py-1 font-semibold text-[#3B2B00]">
                Uncalibrated Confidence • Human Verification Required
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-black/15 bg-[#FAF5EB] p-1.5 text-xs">
        {(
          [
            { id: 'workspace', label: 'Fusion Ranking & 3D Zones', icon: <Layers className="h-3.5 w-3.5" /> },
            { id: 'ablation', label: 'ONNX Hero Pairs & Ablation', icon: <Activity className="h-3.5 w-3.5" /> },
            { id: 'audit', label: 'Sources & PS4 Limitations (9)', icon: <FileCheck2 className="h-3.5 w-3.5" /> },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
                active
                  ? 'border border-[#111111] bg-[#FFE47A] text-[#111111] shadow-[2px_2px_0_#111111]'
                  : 'border border-transparent text-[#514F4B] hover:bg-white hover:text-[#111111]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'workspace' && (
        <div className="space-y-4">
          <ExtrudedZoneMap
            zones={zones}
            selectedZoneId={state.selectedZoneId}
            onSelectZone={state.setSelectedZoneId}
            onFlyTo3DGlobe={onFlyTo3DGlobe}
          />

          <FusionControls
            weights={state.weights}
            normalizedWeights={state.ranking?.normalized_weights}
            enabled={state.enabled}
            minConfidence={state.minConfidence}
            disagreementsOnly={state.disagreementsOnly}
            filteredCount={state.ranking?.filtered_zones ?? 0}
            totalCount={state.ranking?.total_zones ?? 0}
            exportStatus={state.exportStatus}
            onChangeWeight={handleWeightChange}
            onToggleModality={handleToggleModality}
            onChangeMinConfidence={state.setMinConfidence}
            onToggleDisagreementsOnly={state.setDisagreementsOnly}
            onReset={state.resetWeights}
            onExportCsv={() => void state.exportCsv()}
            onExportGeoJson={() => void state.exportGeoJson()}
          />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <RankedZones
                zones={zones}
                selectedZoneId={state.selectedZoneId}
                onSelectZone={state.setSelectedZoneId}
              />
            </div>
            <div className="xl:col-span-7">
              <ZoneEvidence
                zone={state.selectedZone}
                onScoreReport={state.scoreReport}
                onApplyReportToZone={state.applyReportToZone}
                onClearReportOverride={state.clearReportOverride}
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'ablation' && (
        <div className="space-y-4">
          {/* Hero Pairs */}
          <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
            <h3 className="font-display text-[15px] font-bold text-[#111111]">
              damage-spotter Pretrained ONNX GPU Hero Pairs (CC-BY-NC-SA-4.0)
            </h3>
            <p className="mt-0.5 text-[11px] text-[#514F4B]">
              Providers: {(state.audit?.onnx_runtime.providers ?? []).join(', ') || 'CUDAExecutionProvider'} • Formula:{' '}
              <span className="font-mono">{state.audit?.onnx_runtime.formula}</span>
            </p>
            <div className="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {(state.audit?.onnx_runtime.hero_pairs ?? []).map((hp) => (
                <div key={hp.id} className="rounded-lg border border-black/15 bg-[#FAF5EB] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-[13px] font-bold text-[#111111]">{hp.title}</span>
                    <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFD02F]">
                      {hp.image_score.toFixed(4)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <img src={hp.pre_data_uri} alt={`${hp.title} pre`} className="aspect-square w-full rounded border border-black/15 object-cover" />
                    <img src={hp.post_data_uri} alt={`${hp.title} post`} className="aspect-square w-full rounded border border-black/15 object-cover" />
                    <img src={hp.overlay_data_uri} alt={`${hp.title} overlay`} className="aspect-square w-full rounded border border-black/15 object-cover" />
                  </div>
                  <div className="grid grid-cols-2 gap-1 font-mono text-[10px] text-[#514F4B]">
                    <span>Res: {hp.width}×{hp.height}</span>
                    <span>GPU: {hp.inference_ms} ms</span>
                    <span>Bldg px: {hp.building_pixels.toLocaleString()}</span>
                    <span>Destroyed: {hp.pixel_counts.destroyed.toLocaleString()}</span>
                    <span>Major: {hp.pixel_counts.major_damage.toLocaleString()}</span>
                    <span>Minor: {hp.pixel_counts.minor_damage.toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Ablation & HumAID Held-Out */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)] lg:col-span-7">
              <h3 className="font-display text-[15px] font-bold text-[#111111]">
                Modality Ablation vs Named Reference ({state.ablation?.reference_name})
              </h3>
              <p className="mt-0.5 text-[11px] text-[#514F4B]">{state.ablation?.reference_note}</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-black/15 bg-[#FAF5EB] text-[#514F4B]">
                      <th className="p-2">Variant</th>
                      <th className="p-2">Precision</th>
                      <th className="p-2">Recall</th>
                      <th className="p-2">F1</th>
                      <th className="p-2">Spearman ρ</th>
                      <th className="p-2">Top Mandal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(state.ablation?.variants ?? []).map((v) => (
                      <tr key={v.variant} className="border-b border-black/10">
                        <td className="p-2 font-semibold text-[#111111]">{v.label}</td>
                        <td className="p-2 tabular-nums">{v.precision.toFixed(3)}</td>
                        <td className="p-2 tabular-nums">{v.recall.toFixed(3)}</td>
                        <td className="p-2 font-bold tabular-nums">{v.f1.toFixed(3)}</td>
                        <td className="p-2 tabular-nums">{v.spearman.toFixed(3)}</td>
                        <td className="p-2">{v.top_zone}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)] lg:col-span-5">
              <h3 className="font-display text-[15px] font-bold text-[#111111]">
                HumAID Held-Out Test Evaluation
              </h3>
              <p className="mt-0.5 font-mono text-[10px] text-[#514F4B]">
                {state.ablation?.humaid_model_type} • {state.ablation?.humaid_test_rows?.toLocaleString()} held-out tweets
              </p>
              {state.ablation?.humaid_held_out && (
                <div className="mt-3 grid grid-cols-2 gap-2 font-mono">
                  <div className="rounded-lg border border-black/15 bg-[#FAF5EB] p-2.5">
                    <span className="text-[10px] text-[#514F4B]">Held-Out Precision</span>
                    <p className="text-lg font-bold text-[#111111]">
                      {(state.ablation.humaid_held_out.precision * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-black/15 bg-[#FAF5EB] p-2.5">
                    <span className="text-[10px] text-[#514F4B]">Held-Out Recall</span>
                    <p className="text-lg font-bold text-[#111111]">
                      {(state.ablation.humaid_held_out.recall * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-black/15 bg-[#FFE47A]/50 p-2.5">
                    <span className="text-[10px] text-[#514F4B]">Held-Out F1</span>
                    <p className="text-lg font-bold text-[#111111]">
                      {(state.ablation.humaid_held_out.f1 * 100).toFixed(1)}%
                    </p>
                  </div>
                  <div className="rounded-lg border border-black/15 bg-[#E3EFE8] p-2.5">
                    <span className="text-[10px] text-[#514F4B]">ROC AUC</span>
                    <p className="text-lg font-bold text-[#1C4E36]">
                      {state.ablation.humaid_held_out.roc_auc.toFixed(3)}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="space-y-4">
          {/* Claims Boundary */}
          {state.audit && (
            <section className="rounded-xl border border-[#E10500]/35 bg-[#FFF2EE] p-4 text-xs text-[#7A180E]">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#E10500]" />
                <div>
                  <p className="font-display text-[14px] font-bold">Governance & Claims Boundary</p>
                  <p className="mt-1">{state.audit.claims_boundary.statement}</p>
                  <div className="mt-2 flex flex-wrap gap-2 font-mono text-[10px]">
                    <span className="rounded border border-[#E10500]/30 bg-white px-2 py-0.5">
                      team_trained: {String(state.audit.claims_boundary.team_trained)}
                    </span>
                    <span className="rounded border border-[#E10500]/30 bg-white px-2 py-0.5">
                      live_feed: {String(state.audit.claims_boundary.live_feed)}
                    </span>
                    <span className="rounded border border-[#E10500]/30 bg-white px-2 py-0.5">
                      field_validated: {String(state.audit.claims_boundary.field_validated)}
                    </span>
                    <span className="rounded border border-[#E10500]/30 bg-white px-2 py-0.5 font-bold">
                      human_verification_required: {String(state.audit.claims_boundary.human_verification_required)}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* PS4 9 Limitations */}
          <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#111111]">
              <AlertTriangle className="h-4 w-4 text-[#FA500F]" />
              <span>PS4 Required Limitations Disclosure ({state.audit?.ps4_limitations.length ?? 9})</span>
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {(state.audit?.ps4_limitations ?? []).map((lim) => (
                <div key={lim.id} className="rounded-lg border border-black/15 bg-[#FAF5EB] p-3">
                  <p className="font-mono text-[10px] font-bold text-[#FA500F]">{lim.id}</p>
                  <p className="mt-0.5 font-semibold text-[#111111]">{lim.title}</p>
                  <p className="mt-1 text-[11px] text-[#514F4B]">{lim.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Documented Zone Mapping */}
          <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
            <h3 className="font-display text-[15px] font-bold text-[#111111]">
              Documented Imagery-Cell & HumAID-Example Zone Mapping (8 Visakhapatnam Mandals)
            </h3>
            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-[10px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#FAF5EB] text-[#514F4B]">
                    <th className="p-2">Mandal (LGD)</th>
                    <th className="p-2">Imagery Cell</th>
                    <th className="p-2">Crop Box</th>
                    <th className="p-2">imageScore</th>
                    <th className="p-2">HumAID Test Row</th>
                    <th className="p-2">textScore</th>
                    <th className="p-2">WorldPop 2020</th>
                    <th className="p-2">Density/km²</th>
                  </tr>
                </thead>
                <tbody>
                  {(state.audit?.zone_mappings ?? []).map((m) => (
                    <tr key={m.zone_id} className="border-b border-black/10">
                      <td className="p-2 font-semibold text-[#111111]">
                        {m.mandal_name} ({m.subdt_lgd})
                      </td>
                      <td className="p-2">{m.imagery_cell_id}</td>
                      <td className="p-2">[{m.crop_box.join(', ')}]</td>
                      <td className="p-2 tabular-nums">{m.image_score.toFixed(3)}</td>
                      <td className="p-2">#{m.humaid_test_row_index} ({m.humaid_class_label})</td>
                      <td className="p-2 tabular-nums">{m.text_score.toFixed(3)}</td>
                      <td className="p-2 tabular-nums">{Math.round(m.population_2020).toLocaleString()}</td>
                      <td className="p-2 tabular-nums">{Math.round(m.density_per_km2).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* data/sources.json */}
          <section className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-[#111111]">
              <Database className="h-4 w-4 text-[#111111]" />
              <span>Data & Model Provenance (data/sources.json · GET /api/sources)</span>
            </h3>
            <div className="mt-2.5 overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-[10px]">
                <thead>
                  <tr className="border-b border-black/15 bg-[#FAF5EB] text-[#514F4B]">
                    <th className="p-2">Source</th>
                    <th className="p-2">Licence</th>
                    <th className="p-2">Bytes</th>
                    <th className="p-2">SHA-256</th>
                    <th className="p-2">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {(state.sources?.sources ?? []).map((s) => (
                    <tr key={s.id} className="border-b border-black/10">
                      <td className="p-2">
                        <p className="font-semibold text-[#111111]">{s.name}</p>
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all text-[#FA500F] underline"
                        >
                          {s.url}
                        </a>
                      </td>
                      <td className="p-2">{s.licence}</td>
                      <td className="p-2 tabular-nums">{s.size_bytes.toLocaleString()}</td>
                      <td className="p-2 break-all">{s.sha256}</td>
                      <td className="p-2">{s.date}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
