import { useState } from 'react';
import { ChevronDown, ChevronUp, Layers, Sparkles } from 'lucide-react';
import type { GeoJsonFeatureCollection } from '@trinetra/api-client';
import type { GisLayerDefinition } from '../gis/layerRegistry';

export interface LayerControlPanelProps {
  layers: GisLayerDefinition[];
  boundaryData?: Record<string, GeoJsonFeatureCollection>;
  onToggleLayer: (layerId: string) => void;
}

export function LayerControlPanel({ layers, boundaryData, onToggleLayer }: LayerControlPanelProps) {
  const [showPlanned, setShowPlanned] = useState(true);
  const initialLayers = layers.filter((l) => l.category === 'initial');
  const plannedLayers = layers.filter((l) => l.category === 'planned_future');

  return (
    <section aria-label="Geographical Layers" className="space-y-4">
      <div className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[#17243A]">
            <Layers className="h-4 w-4 text-[#1769E0]" />
            <span>Administrative Layers</span>
          </h2>
          <span className="rounded-full bg-[#F5F8FC] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
            {initialLayers.length} layers
          </span>
        </div>

        <ul className="space-y-2">
          {initialLayers.map((layer) => {
            const hasLoadedData =
              Boolean(boundaryData?.[layer.id]?.features?.length) || layer.status !== 'awaiting_data';
            return (
              <li
                key={layer.id}
                className="flex items-center justify-between rounded-lg border border-[#DFE7F0] bg-[#F5F8FC]/60 px-3 py-2 text-[12px] transition-colors hover:border-[#BFDBFE] hover:bg-[#EBF3FE]/40"
              >
                <label className="flex cursor-pointer items-center gap-2.5 font-medium text-[#17243A]">
                  <input
                    type="checkbox"
                    checked={layer.visible}
                    onChange={() => onToggleLayer(layer.id)}
                    className="h-3.5 w-3.5 rounded accent-[#1769E0]"
                  />
                  <span>{layer.displayName}</span>
                </label>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    hasLoadedData
                      ? 'bg-[#EAF7F1] text-[#159B68]'
                      : 'bg-[#FEF6E8] text-[#B45309]'
                  }`}
                >
                  {hasLoadedData ? 'Ready' : 'Awaiting Data'}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <button
          type="button"
          onClick={() => setShowPlanned((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <span className="flex items-center gap-2 text-[14px] font-semibold text-[#17243A]">
            <Sparkles className="h-4 w-4 text-[#64748B]" />
            <span>Planned Future Layers</span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
            <span>{plannedLayers.length} modules</span>
            {showPlanned ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>

        {showPlanned && (
          <div className="mt-3 grid grid-cols-2 gap-1.5">
            {plannedLayers.map((layer) => (
              <div
                key={layer.id}
                className="flex items-center justify-between rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate font-medium text-[#17243A]">{layer.displayName}</span>
                <span className="ml-1 shrink-0 rounded bg-white px-1.5 py-0.5 text-[9px] font-medium text-[#64748B]">
                  Planned
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
