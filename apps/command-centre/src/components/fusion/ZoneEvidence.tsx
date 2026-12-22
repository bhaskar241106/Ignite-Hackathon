import { useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileText,
  Layers,
  Send,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type { FusionReportInferenceResponse, FusionZone } from './useFusionAssessment';

export interface ZoneEvidenceProps {
  zone: FusionZone | null;
  onScoreReport: (text: string, zoneId?: string) => Promise<FusionReportInferenceResponse>;
  onApplyReportToZone: (zoneId: string, text: string) => void;
  onClearReportOverride: (zoneId: string) => void;
}

const SAMPLE_JUDGE_REPORTS = [
  'Urgent rescue needed: 40 families trapped on rooftops after bridge collapse and severe flooding.',
  'Sending prayers and thoughts to everyone affected by the storm tonight.',
  'Power lines down and hospital road blocked by fallen trees near port junction.',
];

export function ZoneEvidence({
  zone,
  onScoreReport,
  onApplyReportToZone,
  onClearReportOverride,
}: ZoneEvidenceProps) {
  const [reportText, setReportText] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportResult, setReportResult] = useState<FusionReportInferenceResponse | null>(null);
  const [imgTab, setImgTab] = useState<'overlay' | 'post' | 'pre'>('overlay');

  if (!zone) {
    return (
      <section className="rounded-xl border border-black/15 bg-white p-4 text-xs">
        <p className="font-semibold text-[#111111]">Select a Visakhapatnam mandal to inspect multimodal evidence.</p>
      </section>
    );
  }

  const handleAnalyzeReport = async (applyToZone: boolean) => {
    const trimmed = reportText.trim();
    if (!trimmed) return;
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await onScoreReport(trimmed, zone.zone_id);
      setReportResult(res);
      if (applyToZone) {
        onApplyReportToZone(zone.zone_id, trimmed);
      }
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Unable to score report text.');
    } finally {
      setReportLoading(false);
    }
  };

  const px = zone.imagery_evidence.pixel_counts;

  return (
    <section
      aria-label="Selected Zone Multimodal Evidence"
      className="space-y-3 rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      {/* Header & Human Verification Mandate */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-black/10 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFD02F]">
              #{zone.rank}
            </span>
            <h3 className="font-display text-[15px] font-bold text-[#111111]">
              {zone.mandal_name} — Evidence Traceability
            </h3>
          </div>
          <p className="mt-1 font-mono text-[11px] text-[#514F4B]">
            LGD Subdistrict {zone.subdt_lgd} • District {zone.district_name} • RankScore{' '}
            <strong className="text-[#111111]">{zone.rank_score.toFixed(3)}</strong> (Priority{' '}
            {zone.priority.toFixed(3)}) • Confidence {Math.round(zone.confidence * 100)}% (uncalibrated heuristic)
          </p>
        </div>

        <div className="rounded-md border border-[#FFAF00]/60 bg-[#FFE47A]/50 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#3B2B00]">
          HUMAN VERIFICATION REQUIRED
        </div>
      </div>

      {/* Disagreement or Corroboration Explanation */}
      <div
        className={`rounded-lg border p-3 ${
          zone.disagreement.flagged
            ? 'border-[#E10500]/40 bg-[#FFF2EE] text-[#7A180E]'
            : 'border-black/15 bg-[#FAF5EB] text-[#111111]'
        }`}
      >
        <div className="flex items-start gap-2">
          {zone.disagreement.flagged ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E10500]" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FA500F]" />
          )}
          <div className="space-y-1">
            <p className="font-semibold">
              {zone.disagreement.flagged ? 'VERIFY FIRST — Modality Disagreement Flagged' : zone.disagreement.status}
            </p>
            <p className="text-[11px] leading-relaxed">{zone.explanation}</p>
            <p className="font-mono text-[10px] opacity-80">
              Contributions sum check: {zone.contributions.imagery.toFixed(6)} + {zone.contributions.text.toFixed(6)} +{' '}
              {zone.contributions.context.toFixed(6)} = {(zone.contributions.imagery + zone.contributions.text + zone.contributions.context).toFixed(6)} (Priority {zone.priority.toFixed(6)})
            </p>
          </div>
        </div>
      </div>

      {/* Modality 1: damage-spotter ONNX GPU Imagery Evidence */}
      <div className="rounded-lg border border-black/15 bg-[#FAF5EB]/70 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#111111]">
            <Eye className="h-4 w-4 text-[#FA500F]" />
            <span>1. Imagery Evidence (damage-spotter ONNX GPU)</span>
          </div>
          <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
            imageScore: {zone.imagery_evidence.image_score.toFixed(4)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="space-y-2 md:col-span-5">
            <div className="inline-flex w-full rounded-md border border-black/15 bg-white p-0.5 font-mono text-[10px]">
              {(
                [
                  { id: 'overlay', label: 'Damage Overlay' },
                  { id: 'post', label: 'Post' },
                  { id: 'pre', label: 'Pre' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setImgTab(t.id)}
                  className={`flex-1 rounded px-2 py-1 font-semibold transition ${
                    imgTab === t.id ? 'bg-[#111111] text-[#FFD02F]' : 'text-[#514F4B] hover:text-[#111111]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <img
              src={
                imgTab === 'overlay'
                  ? zone.imagery_evidence.overlay_data_uri
                  : imgTab === 'post'
                    ? zone.imagery_evidence.post_data_uri
                    : zone.imagery_evidence.pre_data_uri
              }
              alt={`${zone.mandal_name} ${imgTab} imagery cell ${zone.imagery_evidence.cell_id}`}
              className="aspect-square w-full rounded-lg border border-black/20 object-cover bg-[#111111]"
            />
            <div className="flex flex-wrap gap-1.5 font-mono text-[9px] text-[#514F4B]">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#22C55E]" />No Dmg</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#FACC15]" />Minor (0.25)</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#F97316]" />Major (0.60)</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#EF4444]" />Destroyed (1.0)</span>
            </div>
          </div>

          <div className="space-y-2 md:col-span-7">
            <p className="rounded border border-black/10 bg-white px-2.5 py-1.5 text-[11px] text-[#514F4B]">
              <strong className="text-[#111111]">Cell Mapping:</strong> {zone.imagery_evidence.mapping_note}
            </p>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
              <div className="rounded border border-black/10 bg-white p-2">
                <span className="text-[#514F4B]">Building Pixels</span>
                <p className="mt-0.5 font-bold text-[#111111]">{zone.imagery_evidence.building_pixels.toLocaleString()}</p>
              </div>
              <div className="rounded border border-black/10 bg-white p-2">
                <span className="text-[#514F4B]">GPU Inference</span>
                <p className="mt-0.5 font-bold text-[#111111]">{zone.imagery_evidence.inference_ms} ms</p>
              </div>
              <div className="rounded border border-black/10 bg-white p-2">
                <span className="text-[#514F4B]">No Damage / Minor</span>
                <p className="mt-0.5 font-bold text-[#111111]">
                  {px.no_damage.toLocaleString()} / {px.minor_damage.toLocaleString()}
                </p>
              </div>
              <div className="rounded border border-black/10 bg-white p-2">
                <span className="text-[#514F4B]">Major / Destroyed</span>
                <p className="mt-0.5 font-bold text-[#E10500]">
                  {px.major_damage.toLocaleString()} / {px.destroyed.toLocaleString()}
                </p>
              </div>
            </div>
            <p className="font-mono text-[10px] text-[#514F4B]">
              Formula: (0.25×{px.minor_damage} + 0.6×{px.major_damage} + 1.0×{px.destroyed}) / {zone.imagery_evidence.building_pixels} ={' '}
              <strong className="text-[#111111]">{zone.imagery_evidence.image_score.toFixed(4)}</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Modality 2: HumAID Text Evidence + Live Judge Report Tester */}
      <div className="rounded-lg border border-black/15 bg-[#FAF5EB]/70 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#111111]">
            <FileText className="h-4 w-4 text-[#FFAF00]" />
            <span>2. Text Urgency Evidence (HumAID TF-IDF + Logistic Regression)</span>
          </div>
          <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFD02F] tabular-nums">
            textScore: {zone.text_evidence.text_score.toFixed(4)}
          </span>
        </div>

        <div className="rounded border border-black/10 bg-white p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#514F4B]">
            <span>
              {zone.text_evidence.is_custom_override
                ? 'Active Judge Custom Report Override'
                : `HumAID Test Row #${zone.text_evidence.humaid_test_row_index} (${zone.text_evidence.class_label})`}
            </span>
            {zone.text_evidence.is_custom_override && (
              <button
                type="button"
                onClick={() => onClearReportOverride(zone.zone_id)}
                className="font-semibold text-[#E10500] underline"
              >
                Revert to HumAID proxy
              </button>
            )}
          </div>
          <p className="mt-1 text-[12px] font-medium text-[#111111]">“{zone.text_evidence.tweet_text}”</p>
          <p className="mt-1 text-[10px] text-[#514F4B]">{zone.text_evidence.mapping_note}</p>

          {zone.text_evidence.top_terms.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {zone.text_evidence.top_terms.slice(0, 6).map((t) => (
                <span
                  key={t.term}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                    t.contribution >= 0
                      ? 'border-[#FA500F]/40 bg-[#FFF0E6] text-[#8F2B00]'
                      : 'border-black/15 bg-[#F2EBD9] text-[#514F4B]'
                  }`}
                >
                  {t.term} ({t.contribution >= 0 ? '+' : ''}
                  {t.contribution.toFixed(3)})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Live Judge Report Inference Box */}
        <div className="rounded border border-black/15 bg-white p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-[#111111]">
              <Sparkles className="h-3.5 w-3.5 text-[#FA500F]" />
              Live Judge Report Inference (POST /api/reports)
            </span>
            <div className="flex flex-wrap gap-1">
              {SAMPLE_JUDGE_REPORTS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setReportText(sample)}
                  className="rounded border border-black/15 bg-[#FAF5EB] px-1.5 py-0.5 font-mono text-[10px] text-[#111111] hover:bg-[#FFE47A]"
                >
                  Sample {idx + 1}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={2}
            aria-label="Judge report text input"
            value={reportText}
            onChange={(e) => setReportText(e.target.value)}
            placeholder="Enter a crisis report to run live TF-IDF + Logistic Regression inference and see top contributing terms..."
            className="w-full rounded-md border border-black/20 bg-[#FAF5EB] px-2.5 py-1.5 text-[12px] text-[#111111]"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={reportLoading || !reportText.trim()}
              onClick={() => void handleAnalyzeReport(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#111111] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111111] hover:bg-[#FFE47A] disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
              <span>{reportLoading ? 'Scoring...' : 'Score Text Only'}</span>
            </button>
            <button
              type="button"
              disabled={reportLoading || !reportText.trim()}
              onClick={() => void handleAnalyzeReport(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#111111] bg-[#111111] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#FAF5EB] hover:bg-[#FA500F] disabled:opacity-40"
            >
              <Layers className="h-3 w-3" />
              <span>Apply to {zone.mandal_name} & Re-Rank</span>
            </button>
          </div>

          {reportError && <p className="font-mono text-[11px] text-[#E10500]">{reportError}</p>}

          {reportResult && (
            <div className="rounded border border-black/15 bg-[#F2EBD9]/70 p-2.5 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                <span>
                  Predicted Urgency Score:{' '}
                  <strong className="text-[#111111]">{reportResult.inference.text_score.toFixed(4)}</strong> (
                  {reportResult.inference.predicted_urgent ? 'URGENT' : 'NON-URGENT'})
                </span>
                <span className="text-[10px] text-[#514F4B]">
                  Matched vocab features: {reportResult.inference.matched_features}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {reportResult.inference.top_terms.map((t) => (
                  <span
                    key={t.term}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                      t.contribution >= 0
                        ? 'border-[#FA500F]/45 bg-[#FFF0E6] text-[#8F2B00]'
                        : 'border-black/15 bg-white text-[#514F4B]'
                    }`}
                  >
                    {t.term}: tfidf={t.tfidf.toFixed(3)} × coef={t.coef.toFixed(2)} ({t.contribution >= 0 ? '+' : ''}
                    {t.contribution.toFixed(3)})
                  </span>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] text-[#514F4B]">{reportResult.inference.disclaimer}</p>
            </div>
          )}
        </div>
      </div>

      {/* Modality 3: LGD + WorldPop Context Evidence */}
      <div className="rounded-lg border border-black/15 bg-[#FAF5EB]/70 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#111111]">
            <Users className="h-4 w-4 text-[#111111]" />
            <span>3. Context Exposure (LGD Mandal + WorldPop 2020 1km)</span>
          </div>
          <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[11px] font-bold text-white tabular-nums">
            contextScore: {zone.context_evidence.context_score.toFixed(4)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] sm:grid-cols-4">
          <div className="rounded border border-black/10 bg-white p-2">
            <span className="text-[10px] text-[#514F4B]">WorldPop 2020 Pop</span>
            <p className="mt-0.5 font-bold text-[#111111]">
              {Math.round(zone.context_evidence.population_2020).toLocaleString()}
            </p>
          </div>
          <div className="rounded border border-black/10 bg-white p-2">
            <span className="text-[10px] text-[#514F4B]">Mandal Area</span>
            <p className="mt-0.5 font-bold text-[#111111]">{zone.context_evidence.area_km2.toFixed(2)} km²</p>
          </div>
          <div className="rounded border border-black/10 bg-white p-2">
            <span className="text-[10px] text-[#514F4B]">Pop Density</span>
            <p className="mt-0.5 font-bold text-[#111111]">
              {Math.round(zone.context_evidence.density_per_km2).toLocaleString()} /km²
            </p>
          </div>
          <div className="rounded border border-black/10 bg-white p-2">
            <span className="text-[10px] text-[#514F4B]">WorldPop Grid Cells</span>
            <p className="mt-0.5 font-bold text-[#111111]">{zone.worldpop_pixels}</p>
          </div>
        </div>
        <p className="mt-2 font-mono text-[10px] text-[#514F4B]">
          Context Formula: {zone.context_evidence.formula}. LGD status: {zone.lgd_status} (lgd_date: {zone.lgd_date}).
        </p>
      </div>
    </section>
  );
}
