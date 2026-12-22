import { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Calendar,
  Cpu,
  Download,
  Droplets,
  Info,
  Layers,
  Play,
  Satellite,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react';
import type {
  FloodExtentResultRecord,
  SatelliteProcessingRunRecord,
  SatelliteProductRecord,
  WaterChangeResultRecord,
} from '@trinetra/api-client';
import { EmptyState, StatusBadge } from '@trinetra/shared-ui';

export function ObservationInspectorPanel({
  selectedProduct,
  runsCount,
  selectedDistrictName,
}: {
  selectedProduct: SatelliteProductRecord | null;
  runsCount: number;
  selectedDistrictName: string;
}) {
  const [tab, setTab] = useState<'overview' | 'metadata' | 'processing'>('overview');

  return (
    <section
      aria-label="Observation Inspector"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <Info className="h-4 w-4 text-[#1769E0]" />
          <span>Observation Inspector</span>
        </h3>
      </div>

      <div className="mb-3 flex gap-1 border-b border-[#DFE7F0] text-xs">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'metadata', label: 'Metadata' },
            { id: 'processing', label: 'Processing' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`border-b-2 px-3 py-1.5 font-medium transition-colors ${
              tab === t.id
                ? 'border-[#1769E0] text-[#1769E0]'
                : 'border-transparent text-[#64748B] hover:text-[#17243A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!selectedProduct ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6">
          <EmptyState
            title="No observation selected"
            description="Select a Sentinel-1 or Sentinel-2 product from the catalogue or filters to view detailed information."
          />
        </div>
      ) : tab === 'overview' ? (
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Observation ID</dt>
            <dd className="truncate font-mono font-medium text-[#17243A]">{selectedProduct.id}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Satellite Mission</dt>
            <dd className="font-medium text-[#17243A]">{selectedProduct.mission}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Product Type / Sensor</dt>
            <dd className="font-medium text-[#17243A]">{selectedProduct.product_type}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Acquisition Date</dt>
            <dd className="font-medium text-[#17243A]">
              {new Date(selectedProduct.acquisition_time).toLocaleString()}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Geographic Coverage</dt>
            <dd className="font-medium text-[#17243A]">
              {selectedDistrictName || 'Andhra Pradesh'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Product Status</dt>
            <dd>
              <StatusBadge status={selectedProduct.status} />
            </dd>
          </div>
        </dl>
      ) : tab === 'metadata' ? (
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Product Identifier</dt>
            <dd className="truncate font-medium text-[#17243A]">{selectedProduct.product_identifier}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Cloud Coverage</dt>
            <dd className="font-medium text-[#17243A]">
              {selectedProduct.cloud_cover_pct != null ? `${selectedProduct.cloud_cover_pct}%` : 'N/A (SAR)'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Spatial Resolution</dt>
            <dd className="font-medium text-[#17243A]">
              {selectedProduct.spatial_resolution_m ? `${selectedProduct.spatial_resolution_m} m` : 'N/A'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">CRS / Polarization</dt>
            <dd className="font-medium text-[#17243A]">
              {selectedProduct.crs ?? 'EPSG:4326'}
              {selectedProduct.polarization ? ` • ${selectedProduct.polarization}` : ''}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Source</dt>
            <dd className="truncate font-medium text-[#17243A]">{selectedProduct.source_name}</dd>
          </div>
        </dl>
      ) : (
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Processing Status</dt>
            <dd className="font-semibold text-[#1769E0] uppercase">{selectedProduct.status}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Processing Timestamp</dt>
            <dd className="font-medium text-[#17243A]">
              {selectedProduct.processing_time
                ? new Date(selectedProduct.processing_time).toLocaleString()
                : 'Not yet processed'}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#64748B]">Catalogued Runs</dt>
            <dd className="font-medium text-[#17243A]">{runsCount}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5 text-[11px] text-[#64748B]">
            {selectedProduct.quality_notes ?? 'No processing quality notes recorded for this observation.'}
          </div>
        </dl>
      )}
    </section>
  );
}

export function ChangeDetectionPanel({
  waterChanges,
  activeSceneA,
  activeSceneB,
  canRunProcessing,
  onRequestNotice,
}: {
  waterChanges: WaterChangeResultRecord[];
  activeSceneA: SatelliteProductRecord | null;
  activeSceneB: SatelliteProductRecord | null;
  canRunProcessing: boolean;
  onRequestNotice: (msg: string) => void;
}) {
  const latest = waterChanges[0] ?? null;
  const totalAnalysed = latest
    ? latest.persistent_water_area_sq_km +
      latest.newly_inundated_area_sq_km +
      latest.receded_area_sq_km
    : null;
  const changedArea = latest
    ? latest.newly_inundated_area_sq_km + latest.receded_area_sq_km
    : null;
  const changePct =
    totalAnalysed && totalAnalysed > 0 && changedArea !== null
      ? ((changedArea / totalAnalysed) * 100).toFixed(1)
      : null;

  return (
    <section
      aria-label="Change Detection Analysis"
      className="flex flex-col justify-between rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div>
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <TrendingUp className="h-4 w-4 text-[#1769E0]" />
          <span>Change Detection Analysis</span>
        </h3>
        <p className="mt-0.5 text-[12px] text-[#64748B]">
          Analyse surface water and land-cover differences between Observation A and Observation B.
        </p>

        <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
            <dt className="text-[11px] text-[#64748B]">Analysed Area</dt>
            <dd className="mt-1 text-[16px] font-bold text-[#17243A] tabular-nums">
              {totalAnalysed !== null ? `${totalAnalysed.toFixed(2)} km²` : '—'}
            </dd>
          </div>
          <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
            <dt className="text-[11px] text-[#64748B]">Changed Area</dt>
            <dd className="mt-1 text-[16px] font-bold text-[#17243A] tabular-nums">
              {changedArea !== null ? `${changedArea.toFixed(2)} km²` : '—'}
            </dd>
          </div>
          <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
            <dt className="text-[11px] text-[#64748B]">Change (%)</dt>
            <dd className="mt-1 text-[16px] font-bold text-[#17243A] tabular-nums">
              {changePct !== null ? `${changePct}%` : '—'}
            </dd>
          </div>
          <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
            <dt className="text-[11px] text-[#64748B]">Confidence</dt>
            <dd className="mt-1 text-[14px] font-bold text-[#17243A]">
              {latest ? 'Derived (Water Mask)' : '—'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] pt-3">
        <p className="text-[11px] text-[#64748B]">
          Observed surface differences may reflect seasonal variation or agriculture—not confirmed disaster damage.
        </p>
        <button
          type="button"
          disabled={!canRunProcessing || !activeSceneA || !activeSceneB}
          title={
            !canRunProcessing
              ? 'Read-only role cannot trigger processing'
              : !activeSceneA || !activeSceneB
                ? 'Select Observation A and Observation B first'
                : 'Submit change detection job'
          }
          onClick={() =>
            onRequestNotice(
              'Change detection execution requires connecting the Python satellite service (backend/services/satellite) job endpoint to @trinetra/api-client.',
            )
          }
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-1.5 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Run Change Detection</span>
        </button>
      </div>
    </section>
  );
}

export function FloodExtentIntelligencePanel({
  floodExtents,
  runs,
  canRunProcessing,
  onRequestNotice,
}: {
  floodExtents: FloodExtentResultRecord[];
  runs: SatelliteProcessingRunRecord[];
  canRunProcessing: boolean;
  onRequestNotice: (msg: string) => void;
}) {
  const totalInundated = floodExtents.reduce((sum, f) => sum + (f.area_sq_km || 0), 0);
  const latest = floodExtents[0] ?? null;
  const latestRun = runs[0] ?? null;

  return (
    <section
      aria-label="Flood Extent Intelligence"
      className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
            <Waves className="h-4 w-4 text-[#1769E0]" />
            <span>Flood Extent Intelligence</span>
          </h3>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Candidate inundation masks only—distinguished from permanent water and awaiting field validation.
          </p>
        </div>

        <button
          type="button"
          disabled={!canRunProcessing}
          title={canRunProcessing ? 'Trigger flood extent analysis' : 'Read-only role cannot run flood analysis'}
          onClick={() =>
            onRequestNotice(
              'Flood analysis execution requires connecting the Sentinel-1/2 processing pipeline (backend/services/satellite) trigger API to @trinetra/api-client.',
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-1.5 text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Run Flood Analysis</span>
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <Droplets className="h-3.5 w-3.5 text-[#1769E0]" />
            <span>Candidate Inundation</span>
          </dt>
          <dd className="mt-1 text-[18px] font-bold text-[#17243A] tabular-nums">
            {floodExtents.length > 0 ? `${floodExtents.length} polygons` : '—'}
          </dd>
        </div>
        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <Layers className="h-3.5 w-3.5 text-[#159B68]" />
            <span>Estimated Area</span>
          </dt>
          <dd className="mt-1 text-[18px] font-bold text-[#17243A] tabular-nums">
            {floodExtents.length > 0 ? `${totalInundated.toFixed(2)} km²` : '—'}
          </dd>
        </div>
        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <BarChart3 className="h-3.5 w-3.5 text-[#6D4AFF]" />
            <span>Observation Date</span>
          </dt>
          <dd className="mt-1 text-[15px] font-bold text-[#17243A]">
            {latest ? new Date(latest.observation_date).toLocaleDateString() : '—'}
          </dd>
        </div>
        <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
          <dt className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <Cpu className="h-3.5 w-3.5 text-[#E9A23B]" />
            <span>Method</span>
          </dt>
          <dd className="mt-1 truncate text-[14px] font-bold text-[#17243A]">
            {latestRun?.algorithm_name ?? (latest ? latest.water_class.replace(/_/g, ' ') : '—')}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function ProcessingAndFloodSummariesPanel({
  runs,
  floodExtents,
  waterChanges,
}: {
  runs: SatelliteProcessingRunRecord[];
  floodExtents: FloodExtentResultRecord[];
  waterChanges: WaterChangeResultRecord[];
}) {
  const [activeTab, setActiveTab] = useState<'runs' | 'flood'>('runs');

  return (
    <section
      aria-label="Processing Runs and Flood Summaries"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
          <Activity className="h-4 w-4 text-[#1769E0]" />
          <span>Processing Runs & Flood Summaries</span>
        </h3>
      </div>

      <div className="mb-3 flex gap-2 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('runs')}
          className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
            activeTab === 'runs'
              ? 'bg-[#1769E0] text-white'
              : 'border border-[#DFE7F0] bg-[#F5F8FC] text-[#64748B] hover:text-[#17243A]'
          }`}
        >
          Processing Runs ({runs.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('flood')}
          className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
            activeTab === 'flood'
              ? 'bg-[#1769E0] text-white'
              : 'border border-[#DFE7F0] bg-[#F5F8FC] text-[#64748B] hover:text-[#17243A]'
          }`}
        >
          Flood Summaries ({floodExtents.length + waterChanges.length})
        </button>
      </div>

      {activeTab === 'runs' ? (
        runs.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6 text-center">
            <EmptyState
              title="No processing runs"
              description="No satellite flood-processing runs have been executed yet. Raster tile rendering requires COG/tile server configuration."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DFE7F0] text-[11px] font-semibold text-[#64748B]">
                  <th className="py-2 pr-2">Run ID</th>
                  <th className="px-2 py-2">Type</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="py-2 pl-2 text-right">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7]">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-2 font-mono text-[11px] text-[#17243A]">
                      {r.id.slice(0, 8)}
                    </td>
                    <td className="px-2 py-2 text-[#17243A]">
                      {r.algorithm_name} v{r.algorithm_version}
                    </td>
                    <td className="px-2 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="py-2 pl-2 text-right text-[#64748B]">
                      {new Date(r.started_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : floodExtents.length === 0 && waterChanges.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-6 text-center">
          <EmptyState
            title="No flood summaries"
            description="Candidate flood extent and multi-temporal water change results will appear here after processing."
          />
        </div>
      ) : (
        <ul className="space-y-2 text-xs">
          {floodExtents.map((f) => (
            <li key={f.id} className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5">
              <p className="font-semibold text-[#17243A]">
                {f.water_class.replace(/_/g, ' ')} — {f.area_sq_km} sq km
              </p>
              <p className="text-[11px] text-[#64748B]">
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
              <p className="text-[11px] text-[#64748B]">
                New inundation: {wc.newly_inundated_area_sq_km} sq km • Receded:{' '}
                {wc.receded_area_sq_km} sq km • Persistent: {wc.persistent_water_area_sq_km} sq km
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AcquisitionTimelinePanel({
  products,
  onSelectProduct,
}: {
  products: SatelliteProductRecord[];
  onSelectProduct: (p: SatelliteProductRecord) => void;
}) {
  const sorted = [...products].sort(
    (a, b) => Date.parse(a.acquisition_time) - Date.parse(b.acquisition_time),
  );

  return (
    <section
      aria-label="Acquisition Timeline"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
        <Calendar className="h-4 w-4 text-[#1769E0]" />
        <span>Acquisition Timeline</span>
      </h3>
      <p className="mt-0.5 text-[12px] text-[#64748B]">
        Chronological view of satellite acquisitions.
      </p>

      {sorted.length === 0 ? (
        <div className="mt-3 flex flex-1 flex-col items-center justify-center rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-4 py-6 text-center">
          <Calendar className="mb-2 h-6 w-6 text-[#64748B]" />
          <p className="text-[13px] font-semibold text-[#17243A]">No acquisition timeline available</p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Select a region or discover Sentinel-1 / Sentinel-2 products to populate the timeline.
          </p>
        </div>
      ) : (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-2">
          {sorted.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectProduct(p)}
              className="min-w-[165px] shrink-0 rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-2.5 text-left text-xs hover:border-[#BFDBFE] hover:bg-[#EBF3FE]/60"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-semibold text-[#17243A]">
                  {new Date(p.acquisition_time).toLocaleDateString()}
                </span>
                <Satellite className="h-3.5 w-3.5 text-[#1769E0]" />
              </div>
              <p className="mt-1 truncate text-[11px] font-medium text-[#1769E0]">{p.mission}</p>
              <p className="truncate text-[10px] text-[#64748B]">{p.product_type} • {p.status}</p>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function SatelliteQuickActionsPanel({
  canRunProcessing,
  hasProducts,
  onRunProcessingNotice,
  onFocusComparison,
  onExportAnalysis,
  onViewReports,
}: {
  canRunProcessing: boolean;
  hasProducts: boolean;
  onRunProcessingNotice: () => void;
  onFocusComparison: () => void;
  onExportAnalysis: () => void;
  onViewReports?: (() => void) | undefined;
}) {
  return (
    <section
      aria-label="Satellite Quick Actions"
      className="flex flex-col rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
    >
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-[#17243A]">
        <Zap className="h-4 w-4 text-[#1769E0]" />
        <span>Quick Actions</span>
      </h3>
      <p className="mt-0.5 text-[12px] text-[#64748B]">
        Common operations for satellite intelligence.
      </p>

      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          disabled={!canRunProcessing}
          title={canRunProcessing ? 'Trigger satellite processing' : 'Read-only role cannot run processing'}
          onClick={onRunProcessingNotice}
          className="flex items-center gap-2.5 rounded-xl border border-[#BFDBFE] bg-[#EBF3FE] px-3.5 py-2.5 text-left text-xs font-semibold text-[#1769E0] hover:bg-[#DCEAFE] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-4 w-4 shrink-0" />
          <span>Run New Processing</span>
        </button>

        <button
          type="button"
          onClick={onFocusComparison}
          className="flex items-center gap-2.5 rounded-xl border border-[#DDD6FE] bg-[#F3EFFE] px-3.5 py-2.5 text-left text-xs font-semibold text-[#5B21B6] hover:bg-[#EAE2FD]"
        >
          <ArrowLeftRight className="h-4 w-4 shrink-0 text-[#6D4AFF]" />
          <span>Compare Observations</span>
        </button>

        <button
          type="button"
          disabled={!hasProducts}
          title={hasProducts ? 'Export satellite catalogue CSV' : 'No satellite products to export'}
          onClick={onExportAnalysis}
          className="flex items-center gap-2.5 rounded-xl border border-[#BCE8D4] bg-[#EAF7F1] px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F6E49] hover:bg-[#D9F1E6] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4 shrink-0 text-[#159B68]" />
          <span>Export Analysis</span>
        </button>

        <button
          type="button"
          disabled={!onViewReports}
          onClick={onViewReports}
          className="flex items-center gap-2.5 rounded-xl border border-[#FDE2B8] bg-[#FEF6E8] px-3.5 py-2.5 text-left text-xs font-semibold text-[#9A5B13] hover:bg-[#FDECD2] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <BarChart3 className="h-4 w-4 shrink-0 text-[#E9A23B]" />
          <span>View Reports</span>
        </button>
      </div>
    </section>
  );
}
