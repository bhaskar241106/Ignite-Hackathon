import { useEffect, useState } from 'react';
import { Building2, Database, Droplets, HeartPulse, Route } from 'lucide-react';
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
      {exposure && (
        <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-[#17243A]">
                Spatial Exposure Baseline (2 km Sample Query)
              </h3>
              <p className="mt-0.5 text-[12px] text-[#64748B]">{exposure.provenance_note}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Building2 className="h-3.5 w-3.5 text-[#1769E0]" />
                <span>Mapped Buildings</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure.mapped_building_footprints}
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Route className="h-3.5 w-3.5 text-[#159B68]" />
                <span>Road Segments</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure.nearby_road_segments}{' '}
                <span className="text-[11px] font-normal text-[#64748B]">
                  ({exposure.nearby_road_length_m}m)
                </span>
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <HeartPulse className="h-3.5 w-3.5 text-[#DC4545]" />
                <span>Healthcare Facilities</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure.nearby_healthcare_facilities}
              </dd>
            </div>
            <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
              <dt className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                <Droplets className="h-3.5 w-3.5 text-[#1769E0]" />
                <span>Water Features</span>
              </dt>
              <dd className="mt-1 text-[20px] font-bold text-[#17243A] tabular-nums">
                {exposure.nearby_water_features}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-[#17243A]">
              <Database className="h-4 w-4 text-[#1769E0]" />
              <span>External Dataset Catalogue & Provenance</span>
            </h3>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Tracks source, licence, reference date, and actual import status (distinguishing investigated from imported).
            </p>
          </div>
          <span className="rounded-full bg-[#F5F8FC] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
            {datasets.length} datasets
          </span>
        </div>

        {loading && <LoadingState message="Loading dataset catalogue..." />}
        {error && <ErrorState message={error} />}
        {!loading && !error && datasets.length === 0 && (
          <EmptyState
            title="No external datasets catalogued"
            description="No dataset provenance entries exist in external_datasets yet."
          />
        )}
        {!loading && !error && datasets.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {datasets.map((ds) => {
              const isImported = ds.import_status.toLowerCase() === 'imported';
              return (
                <div
                  key={ds.id}
                  className="flex flex-col justify-between rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/60 p-3 text-[12px]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold leading-snug text-[#17243A]">
                        {ds.dataset_title}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          isImported
                            ? 'bg-[#EAF7F1] text-[#159B68]'
                            : 'bg-[#FEF6E8] text-[#B45309]'
                        }`}
                      >
                        {ds.import_status}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#64748B]">
                      <span className="font-medium text-[#17243A]">Source:</span> {ds.source_name}
                      {ds.spatial_resolution_m ? ` • ${ds.spatial_resolution_m}m` : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      <span className="font-medium text-[#17243A]">Licence:</span>{' '}
                      {ds.licence_info ?? 'Verify'}
                    </p>
                  </div>
                  {ds.known_limitations && (
                    <p className="mt-2 border-t border-[#DFE7F0] pt-1.5 text-[11px] text-[#64748B]">
                      {ds.known_limitations}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
