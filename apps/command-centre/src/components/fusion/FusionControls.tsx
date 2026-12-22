import { Download, Filter, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { FusionEnabled, FusionWeights, ModalityKey } from './useFusionAssessment';

export interface FusionControlsProps {
  weights: FusionWeights;
  normalizedWeights?: FusionWeights;
  enabled: FusionEnabled;
  minConfidence: number;
  disagreementsOnly: boolean;
  filteredCount: number;
  totalCount: number;
  exportStatus?: string | null;
  onChangeWeight: (modality: ModalityKey, value: number) => void;
  onToggleModality: (modality: ModalityKey) => void;
  onChangeMinConfidence: (value: number) => void;
  onToggleDisagreementsOnly: (value: boolean) => void;
  onReset: () => void;
  onExportCsv: () => void;
  onExportGeoJson: () => void;
}

const MODALITY_META: Array<{
  key: ModalityKey;
  label: string;
  modelTag: string;
  barColor: string;
}> = [
  {
    key: 'imagery',
    label: 'Imagery Damage',
    modelTag: 'damage-spotter ONNX',
    barColor: '#FA500F',
  },
  {
    key: 'text',
    label: 'Crisis Text',
    modelTag: 'HumAID TF-IDF LogReg',
    barColor: '#FFAF00',
  },
  {
    key: 'context',
    label: 'Pop & Density Context',
    modelTag: 'LGD + WorldPop 2020',
    barColor: '#111111',
  },
];

export function FusionControls({
  weights,
  normalizedWeights,
  enabled,
  minConfidence,
  disagreementsOnly,
  filteredCount,
  totalCount,
  exportStatus,
  onChangeWeight,
  onToggleModality,
  onChangeMinConfidence,
  onToggleDisagreementsOnly,
  onReset,
  onExportCsv,
  onExportGeoJson,
}: FusionControlsProps) {
  const activeCount = Object.values(enabled).filter(Boolean).length;

  return (
    <section
      aria-label="Fusion Weight and Filter Controls"
      className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-2.5">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[#FA500F]" />
          <div>
            <h3 className="font-display text-[14px] font-bold text-[#111111]">
              Judge Fusion Controls & Renormalisation
            </h3>
            <p className="text-[11px] text-[#514F4B]">
              Default 0.50 / 0.30 / 0.20. Toggling or adjusting weights automatically renormalises active modalities to 100%.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-md border border-black/20 bg-[#FAF5EB] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFE47A]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset 50/30/20</span>
          </button>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#111111] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFE47A]"
          >
            <Download className="h-3.5 w-3.5 text-[#FA500F]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onExportGeoJson}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#111111] bg-[#111111] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#FAF5EB] transition hover:bg-[#FA500F]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export GeoJSON</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {MODALITY_META.map((mod) => {
          const isOn = enabled[mod.key];
          const rawVal = weights[mod.key];
          const normPct = normalizedWeights ? Math.round(normalizedWeights[mod.key] * 100) : Math.round(rawVal * 100);
          const cannotDisable = isOn && activeCount <= 1;

          return (
            <div
              key={mod.key}
              className={`rounded-lg border p-3 transition ${
                isOn ? 'border-black/20 bg-[#FAF5EB]' : 'border-black/10 bg-[#F2EBD9]/50 opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-[#111111]">
                  <input
                    type="checkbox"
                    aria-label={`Enable ${mod.label}`}
                    checked={isOn}
                    disabled={cannotDisable}
                    onChange={() => onToggleModality(mod.key)}
                    className="h-3.5 w-3.5 accent-[#FA500F]"
                  />
                  <span>{mod.label}</span>
                </label>
                <span className="rounded border border-black/15 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-[#111111] tabular-nums">
                  {isOn ? `${normPct}%` : 'OFF'}
                </span>
              </div>
              <p className="mt-1 font-mono text-[10px] text-[#514F4B]">{mod.modelTag}</p>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  type="range"
                  aria-label={`${mod.label} weight`}
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={!isOn}
                  value={rawVal}
                  onChange={(e) => onChangeWeight(mod.key, Number(e.target.value))}
                  className="w-full accent-[#FA500F]"
                />
                <span className="w-10 text-right font-mono text-[11px] font-semibold text-[#111111] tabular-nums">
                  {rawVal.toFixed(2)}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                <div
                  className="h-full transition-all"
                  style={{ width: `${isOn ? normPct : 0}%`, backgroundColor: mod.barColor }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/10 bg-[#F2EBD9]/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-[#514F4B]" />
            <label htmlFor="fusion-min-conf" className="font-medium text-[#111111]">
              Min Confidence (heuristic):
            </label>
            <input
              id="fusion-min-conf"
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={minConfidence}
              onChange={(e) => onChangeMinConfidence(Number(e.target.value))}
              className="w-28 accent-[#FA500F]"
            />
            <span className="w-11 font-mono text-[11px] font-bold text-[#111111] tabular-nums">
              {Math.round(minConfidence * 100)}%
            </span>
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[#111111]">
            <input
              type="checkbox"
              checked={disagreementsOnly}
              onChange={(e) => onToggleDisagreementsOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#E10500]"
            />
            <span>VERIFY FIRST Disagreements Only (|Img−Txt| &gt; 0.35)</span>
          </label>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="rounded border border-black/15 bg-white px-2 py-0.5 text-[#111111]">
            Showing {filteredCount}/{totalCount} Visakhapatnam mandals
          </span>
          {exportStatus && (
            <span className="rounded border border-[#1C4E36]/30 bg-[#E3EFE8] px-2 py-0.5 text-[#1C4E36]">
              {exportStatus}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
