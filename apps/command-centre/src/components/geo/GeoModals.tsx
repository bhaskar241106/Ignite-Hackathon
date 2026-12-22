import { useState } from 'react';
import { CheckCircle2, ExternalLink, Info, Layers, ShieldAlert, X } from 'lucide-react';
import type { ExternalDatasetRecord, GeoJsonFeatureCollection } from '@trinetra/api-client';
import type { GisLayerDefinition } from '../../gis/layerRegistry';

export interface GeoHistoryEvent {
  id: string;
  eventType: string;
  targetName: string;
  timestamp: string;
  actor: string;
  result: 'Success' | 'Pending' | 'Notice';
}

export function LayerManagementModal({
  layers,
  boundaryData,
  lastUpdatedAt,
  onToggleLayer,
  onClose,
}: {
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  lastUpdatedAt: string | null;
  onToggleLayer: (layerId: string) => void;
  onClose: () => void;
}) {
  const initialLayers = layers.filter((l) => l.category === 'initial');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage Administrative Layers"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-[#1769E0]" />
            <h3 className="text-[16px] font-semibold text-[#17243A]">Manage Administrative Layers</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close layer manager"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          {initialLayers.map((layer) => {
            const featureCount = boundaryData[layer.id]?.features?.length ?? 0;
            const isReady = featureCount > 0 || layer.status === 'ready';
            return (
              <div
                key={layer.id}
                className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/60 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-[#17243A]">
                    <input
                      type="checkbox"
                      checked={layer.visible}
                      onChange={() => onToggleLayer(layer.id)}
                      className="h-4 w-4 accent-[#1769E0]"
                    />
                    <span>{layer.displayName}</span>
                  </label>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isReady ? 'bg-[#EAF7F1] text-[#159B68]' : 'bg-[#FEF6E8] text-[#B45309]'
                    }`}
                  >
                    {isReady ? 'Ready' : 'Awaiting Data'}
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-[#64748B] sm:grid-cols-3">
                  <div>
                    <dt className="font-medium text-[#17243A]">Source</dt>
                    <dd>{layer.dataSource}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-[#17243A]">Features Loaded</dt>
                    <dd>{featureCount > 0 ? `${featureCount} features` : 'No polygons loaded'}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-[#17243A]">Last Synced</dt>
                    <dd>{lastUpdatedAt ? new Date(lastUpdatedAt).toLocaleDateString() : '—'}</dd>
                  </div>
                </dl>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PlannedLayerModal({
  layer,
  onClose,
}: {
  layer: GisLayerDefinition;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Planned Layer Details: ${layer.displayName}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <div>
            <h3 className="text-[16px] font-semibold text-[#17243A]">{layer.displayName}</h3>
            <p className="text-[12px] text-[#64748B]">Planned Geographical Layer Specification</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close planned layer details"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="space-y-2.5 text-xs">
          <div className="flex justify-between rounded-lg bg-[#F5F8FC] px-3 py-2">
            <dt className="font-medium text-[#64748B]">Implementation Status</dt>
            <dd className="rounded-full bg-[#FEF6E8] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
              Planned (Not Implemented)
            </dd>
          </div>
          <div className="flex justify-between rounded-lg bg-[#F5F8FC] px-3 py-2">
            <dt className="font-medium text-[#64748B]">Geometry Type</dt>
            <dd className="font-semibold text-[#17243A] uppercase">{layer.layerType}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] px-3 py-2">
            <dt className="font-medium text-[#64748B]">Potential Data Source</dt>
            <dd className="mt-0.5 font-medium text-[#17243A]">{layer.dataSource}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] px-3 py-2">
            <dt className="font-medium text-[#64748B]">Known Limitations & Dependencies</dt>
            <dd className="mt-0.5 text-[#17243A]">
              Requires dataset acquisition, PostGIS import, and schema validation before map activation.
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function DatasetDetailsModal({
  dataset,
  onClose,
}: {
  dataset: ExternalDatasetRecord;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Dataset Details: ${dataset.dataset_title}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-3 border-b border-[#DFE7F0] pb-3">
          <div>
            <h3 className="text-[16px] font-semibold text-[#17243A]">{dataset.dataset_title}</h3>
            <p className="text-[12px] text-[#64748B]">
              {dataset.source_name} • {dataset.dataset_category}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dataset details"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Import Status</dt>
            <dd className="mt-0.5 font-semibold text-[#17243A] uppercase">{dataset.import_status}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Processing / Validation</dt>
            <dd className="mt-0.5 font-semibold text-[#17243A] uppercase">{dataset.processing_status}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Licence</dt>
            <dd className="mt-0.5 font-medium text-[#17243A]">{dataset.licence_info ?? 'Verify'}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Reference / Observation Date</dt>
            <dd className="mt-0.5 font-medium text-[#17243A]">{dataset.observation_date ?? '—'}</dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Spatial Resolution</dt>
            <dd className="mt-0.5 font-medium text-[#17243A]">
              {dataset.spatial_resolution_m ? `${dataset.spatial_resolution_m} m` : 'Vector / Administrative'}
            </dd>
          </div>
          <div className="rounded-lg bg-[#F5F8FC] p-2.5">
            <dt className="text-[#64748B]">Coordinate System & Format</dt>
            <dd className="mt-0.5 font-medium text-[#17243A]">
              {dataset.coordinate_system ?? 'EPSG:4326'} • {dataset.file_format ?? 'Standard'}
            </dd>
          </div>
        </dl>

        {dataset.known_limitations && (
          <div className="mt-3 rounded-lg border border-[#FDE2B8] bg-[#FEF6E8] p-3 text-xs text-[#9A5B13]">
            <p className="font-semibold">Known Limitations & Provenance Notes</p>
            <p className="mt-0.5">{dataset.known_limitations}</p>
          </div>
        )}

        {dataset.source_url && (
          <div className="mt-3 flex justify-end">
            <a
              href={dataset.source_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] px-3 py-1.5 text-xs font-medium text-[#1769E0] hover:bg-[#DCEAFE]"
            >
              <span>Official Source</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

export function AddDatasetModal({
  canManage,
  onClose,
}: {
  canManage: boolean;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [licence, setLicence] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !source.trim() || !licence.trim()) {
      setErrorMsg('Dataset name, source, and licence are required.');
      return;
    }
    setErrorMsg(null);
    setSubmittedNotice(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Register External Dataset"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <h3 className="text-[16px] font-semibold text-[#17243A]">Register External Dataset</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close register dataset dialog"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!canManage ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-[#FDE2B8] bg-[#FEF6E8] p-3 text-xs text-[#9A5B13]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Read-only role cannot register or modify external datasets.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-[#17243A]">Dataset Name *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., APSDMA Flood Hazard Zones"
                className="mt-1 w-full rounded-lg border border-[#DFE7F0] px-3 py-1.5 text-[#17243A]"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-medium text-[#17243A]">Source *</label>
                <input
                  type="text"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="e.g., APSAC / NRSC"
                  className="mt-1 w-full rounded-lg border border-[#DFE7F0] px-3 py-1.5 text-[#17243A]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#17243A]">Licence *</label>
                <input
                  type="text"
                  value={licence}
                  onChange={(e) => setLicence(e.target.value)}
                  placeholder="e.g., ODbL 1.0 / CC-BY-4.0"
                  className="mt-1 w-full rounded-lg border border-[#DFE7F0] px-3 py-1.5 text-[#17243A]"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-[#17243A]">Official Source URL</label>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-[#DFE7F0] px-3 py-1.5 text-[#17243A]"
              />
            </div>

            {errorMsg && <p className="font-medium text-[#DC4545]">{errorMsg}</p>}
            {submittedNotice && (
              <div className="flex items-start gap-2 rounded-lg border border-[#BFDBFE] bg-[#EBF3FE] p-2.5 text-[#17243A]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1769E0]" />
                <span>
                  Validation passed. Backend write endpoint (<code>createExternalDataset</code>) is not yet
                  available in <code>@trinetra/api-client</code>; no fake database record was created.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#DFE7F0] px-3 py-1.5 font-medium text-[#64748B] hover:bg-[#F5F8FC]"
              >
                Close
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1769E0] px-3.5 py-1.5 font-semibold text-white hover:bg-[#1357BD]"
              >
                Validate & Submit
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function DatasetHistoryModal({
  events,
  onClose,
}: {
  events: GeoHistoryEvent[];
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Complete Dataset History"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/40 p-4"
    >
      <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-[#DFE7F0] bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#DFE7F0] pb-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-[#1769E0]" />
            <h3 className="text-[16px] font-semibold text-[#17243A]">Dataset & Layer Session History</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dataset history"
            className="rounded-lg p-1 text-[#64748B] hover:bg-[#F5F8FC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="divide-y divide-[#EEF2F7] text-xs">
          {events.map((ev) => (
            <li key={ev.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="font-semibold text-[#17243A]">
                  {ev.targetName} — <span className="font-normal text-[#64748B]">{ev.eventType}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  {ev.actor} • {new Date(ev.timestamp).toLocaleString()}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#F5F8FC] px-2 py-0.5 text-[10px] font-semibold text-[#17243A]">
                {ev.result}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
