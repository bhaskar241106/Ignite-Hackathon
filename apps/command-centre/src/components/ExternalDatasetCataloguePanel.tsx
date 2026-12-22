import { useEffect, useState } from 'react';
import type { ExternalDatasetRecord, LocationExposureSummary, TrinetraApiClient } from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState } from '@trinetra/shared-ui';

export function ExternalDatasetCataloguePanel({
  apiClient,
}: {
  apiClient: TrinetraApiClient | null;
}) {
  const [datasets, setDatasets] = useState<ExternalDatasetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exposure, setExposure] = useState<LocationExposureSummary | null>(null);

  useEffect(() => {
    if (!apiClient) return;
    setLoading(true);
    void Promise.all([
      apiClient.listExternalDatasets(),
      apiClient.getLocationExposureSummary(80.648, 16.5062, 2000),
    ]).then(([dsRes, expRes]) => {
      if (dsRes.ok) setDatasets(dsRes.data);
      else setError(dsRes.error.message);

      if (expRes.ok) setExposure(expRes.data);
      setLoading(false);
    });
  }, [apiClient]);

  return (
    <div className="space-y-4">
      <section className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
        <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
          External Dataset Catalogue & Provenance
        </h3>
        <p className="mt-1 text-[11px] text-slate-400">
          Tracks source, licence, reference date, and actual import status (distinguishing investigated from imported).
        </p>

        {loading && <LoadingState message="Loading dataset catalogue..." />}
        {error && <ErrorState message={error} />}
        {!loading && !error && datasets.length === 0 && (
          <EmptyState
            title="No external datasets catalogued"
            description="No dataset provenance entries exist in external_datasets yet."
          />
        )}
        {!loading && !error && datasets.length > 0 && (
          <ul className="mt-2.5 space-y-2">
            {datasets.map((ds) => (
              <li
                key={ds.id}
                className="rounded border border-slate-800 bg-slate-950/70 p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-100">{ds.dataset_title}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300 uppercase">
                    {ds.import_status}
                  </span>
                </div>
                <p className="mt-1 text-slate-400">
                  Source: {ds.source_name} • Licence: {ds.licence_info ?? 'Verify'}
                  {ds.spatial_resolution_m ? ` • ${ds.spatial_resolution_m}m` : ''}
                </p>
                {ds.known_limitations && (
                  <p className="mt-0.5 text-slate-500">{ds.known_limitations}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {exposure && (
        <section className="rounded border border-slate-800 bg-slate-900 p-3 text-xs">
          <h3 className="font-semibold tracking-wider text-slate-300 uppercase">
            Spatial Exposure Baseline (2 km Sample Query)
          </h3>
          <p className="mt-1 text-[11px] text-slate-400">{exposure.provenance_note}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <dt className="text-slate-400">Mapped Buildings</dt>
              <dd className="font-mono text-sm font-semibold text-slate-100">
                {exposure.mapped_building_footprints}
              </dd>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <dt className="text-slate-400">Road Segments</dt>
              <dd className="font-mono text-sm font-semibold text-slate-100">
                {exposure.nearby_road_segments} ({exposure.nearby_road_length_m}m)
              </dd>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <dt className="text-slate-400">Healthcare Facilities</dt>
              <dd className="font-mono text-sm font-semibold text-slate-100">
                {exposure.nearby_healthcare_facilities}
              </dd>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <dt className="text-slate-400">Water Features</dt>
              <dd className="font-mono text-sm font-semibold text-slate-100">
                {exposure.nearby_water_features}
              </dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}
