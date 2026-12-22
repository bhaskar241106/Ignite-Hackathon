import { useEffect, useState } from 'react';
import type {
  FloodExtentResultRecord,
  GeoJsonFeatureCollection,
  SatelliteProcessingRunRecord,
  SatelliteProductRecord,
  TrinetraApiClient,
  WaterChangeResultRecord,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge } from '@trinetra/shared-ui';
import { INITIAL_AND_PLANNED_LAYERS } from '../gis/layerRegistry';
import { TrinetraMap } from './TrinetraMap';

export function SatelliteIntelligenceView({
  apiClient,
}: {
  apiClient: TrinetraApiClient | null;
}) {
  const [missionFilter, setMissionFilter] = useState<'ALL' | 'Sentinel-1' | 'Sentinel-2'>('ALL');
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

  useEffect(() => {
    if (!apiClient) return;
    setLoading(true);
    setError(null);
    void Promise.all([
      apiClient.listSatelliteProducts(
        missionFilter === 'ALL' ? { limit: 30 } : { limit: 30, mission: missionFilter },
      ),
      apiClient.listSatelliteProcessingRuns({ limit: 20 }),
      apiClient.listFloodExtentResults({ limit: 20 }),
      apiClient.listWaterChangeResults({ limit: 20 }),
    ]).then(([prodRes, runRes, floodRes, wcRes]) => {
      if (prodRes.ok) setProducts(prodRes.data);
      else setError(prodRes.error.message);

      if (runRes.ok) setRuns(runRes.data);
      if (floodRes.ok) setFloodExtents(floodRes.data);
      if (wcRes.ok) setWaterChanges(wcRes.data);
      setLoading(false);
    });
  }, [apiClient, missionFilter]);

  const boundaryData: Record<string, GeoJsonFeatureCollection> = {
    'ap-state-boundary': {
      type: 'FeatureCollection',
      features: [
        ...(showS1Footprints
          ? products
              .filter((p) => p.mission === 'Sentinel-1' && p.footprint)
              .map((p) => ({
                type: 'Feature' as const,
                id: p.id,
                geometry: p.footprint as unknown as Record<string, unknown>,
                properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
              }))
          : []),
        ...(showS2Footprints
          ? products
              .filter((p) => p.mission === 'Sentinel-2' && p.footprint)
              .map((p) => ({
                type: 'Feature' as const,
                id: p.id,
                geometry: p.footprint as unknown as Record<string, unknown>,
                properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
              }))
          : []),
      ],
    },
    'ap-district-boundaries': {
      type: 'FeatureCollection',
      features: showFloodPolygons
        ? floodExtents.map((f) => ({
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <div>
          <h2 className="font-semibold text-slate-100">
            Satellite Intelligence (Sentinel-1 SAR & Sentinel-2 Optical)
          </h2>
          <p className="text-[11px] text-slate-400">
            Observations show actual acquisition dates and candidate water masks—never presented as live imagery or confirmed building damage.
          </p>
        </div>
        <select
          aria-label="Filter by satellite mission"
          value={missionFilter}
          onChange={(e) => setMissionFilter(e.target.value as 'ALL' | 'Sentinel-1' | 'Sentinel-2')}
          className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
        >
          <option value="ALL">All Missions</option>
          <option value="Sentinel-1">Sentinel-1 (SAR)</option>
          <option value="Sentinel-2">Sentinel-2 (Optical)</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="flex h-[380px] flex-col overflow-hidden rounded border border-slate-800 bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-200">Satellite Footprints & Candidate Flood Extent</span>
              <div className="flex gap-3 text-[11px] text-slate-300">
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={showS1Footprints}
                    onChange={(e) => setShowS1Footprints(e.target.checked)}
                  />
                  Sentinel-1
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={showS2Footprints}
                    onChange={(e) => setShowS2Footprints(e.target.checked)}
                  />
                  Sentinel-2
                </label>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={showFloodPolygons}
                    onChange={(e) => setShowFloodPolygons(e.target.checked)}
                  />
                  Candidate Inundation
                </label>
              </div>
            </div>
            <div className="flex-1">
              <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS} boundaryData={boundaryData} flyToOnMarkerClick={false} />
            </div>
          </div>

          <section className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
            <h3 className="mb-2 font-semibold tracking-wider text-slate-300 uppercase">
              Satellite Observation Catalogue (Chronological)
            </h3>
            {loading && <LoadingState message="Loading satellite products..." />}
            {error && <ErrorState message={error} />}
            {!loading && !error && products.length === 0 && (
              <EmptyState
                title="No satellite products catalogued"
                description="No Sentinel-1 or Sentinel-2 products have been discovered or processed in satellite_products yet."
              />
            )}
            {!loading && !error && products.length > 0 && (
              <ul className="divide-y divide-slate-800/80">
                {products.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(p)}
                      className={`flex w-full items-center justify-between py-2 text-left hover:bg-slate-800/40 ${
                        selectedProduct?.id === p.id ? 'bg-sky-950/30' : ''
                      }`}
                    >
                      <div>
                        <p className="font-medium text-slate-100">{p.product_identifier}</p>
                        <p className="text-[11px] text-slate-400">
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

        <aside className="space-y-4 text-xs">
          <section className="rounded border border-slate-800 bg-slate-900 p-3">
            <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
              Observation Inspector
            </h3>
            {!selectedProduct ? (
              <div className="mt-2">
                <EmptyState
                  title="No observation selected"
                  description="Select a Sentinel-1 or Sentinel-2 product to inspect acquisition metadata, cloud cover, and processing status."
                />
              </div>
            ) : (
              <dl className="mt-2 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Mission</dt>
                  <dd className="text-slate-100">{selectedProduct.mission}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Acquisition Date</dt>
                  <dd className="text-slate-100">
                    {new Date(selectedProduct.acquisition_time).toLocaleString()}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Source</dt>
                  <dd className="text-slate-100">{selectedProduct.source_name}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Resolution</dt>
                  <dd className="text-slate-100">
                    {selectedProduct.spatial_resolution_m
                      ? `${selectedProduct.spatial_resolution_m} m`
                      : 'N/A'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Cloud Coverage</dt>
                  <dd className="text-slate-100">
                    {selectedProduct.cloud_cover_pct != null
                      ? `${selectedProduct.cloud_cover_pct}%`
                      : 'N/A (SAR)'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Status</dt>
                  <dd className="text-sky-300 uppercase">{selectedProduct.status}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="rounded border border-slate-800 bg-slate-900 p-3">
            <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
              Processing Runs ({runs.length}) & Flood Summaries ({floodExtents.length})
            </h3>
            {runs.length === 0 && waterChanges.length === 0 ? (
              <p className="mt-2 text-[11px] text-slate-400">
                No satellite flood-processing runs have been executed yet. Raster tile rendering requires COG/tile server configuration.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-[11px]">
                {floodExtents.map((f) => (
                  <li key={f.id} className="rounded border border-slate-800 bg-slate-950 p-2">
                    <p className="font-medium text-slate-200">
                      {f.water_class.replace(/_/g, ' ')} — {f.area_sq_km} sq km
                    </p>
                    <p className="text-slate-400">
                      Observed: {new Date(f.observation_date).toLocaleDateString()}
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
