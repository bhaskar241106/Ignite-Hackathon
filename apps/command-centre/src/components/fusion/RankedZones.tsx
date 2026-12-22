import { AlertTriangle, CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import { EmptyState } from '@trinetra/shared-ui';
import type { FusionZone } from './useFusionAssessment';

export interface RankedZonesProps {
  zones: FusionZone[];
  selectedZoneId: string | null;
  onSelectZone: (zoneId: string) => void;
}

export function RankedZones({ zones, selectedZoneId, onSelectZone }: RankedZonesProps) {
  if (zones.length === 0) {
    return (
      <EmptyState
        title="No Visakhapatnam mandals match current filters"
        description="Lower the Min Confidence threshold or disable the VERIFY FIRST filter to view all 8 mandals."
      />
    );
  }

  return (
    <section
      aria-label="Ranked Visakhapatnam Mandals"
      className="rounded-xl border border-black/15 bg-white p-4 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-black/10 pb-2">
        <div>
          <h3 className="font-display text-[14px] font-bold text-[#111111]">
            Priority-Ranked Visakhapatnam Mandals ({zones.length})
          </h3>
          <p className="text-[11px] text-[#514F4B]">
            Sorted by rankScore desc; VERIFY FIRST zones apply 0.82× multiplier when |Imagery − Text| &gt; 0.35.
          </p>
        </div>
      </div>

      <ul className="space-y-2">
        {zones.map((z) => {
          const isSelected = z.zone_id === selectedZoneId;
          const flagged = z.disagreement.flagged;
          const imgPct = Math.round(z.contributions.imagery * 100);
          const txtPct = Math.round(z.contributions.text * 100);
          const ctxPct = Math.round(z.contributions.context * 100);

          return (
            <li key={z.zone_id}>
              <button
                type="button"
                onClick={() => onSelectZone(z.zone_id)}
                className={`w-full rounded-lg border p-3 text-left transition ${
                  isSelected
                    ? 'border-[#111111] bg-[#FFE47A]/55 shadow-[2px_2px_0_#111111]'
                    : 'border-black/15 bg-[#FAF5EB]/70 hover:border-black/30 hover:bg-[#FAF5EB]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-[#111111] px-1.5 font-mono text-[10px] font-bold text-[#FAF5EB]">
                        #{z.rank}
                      </span>
                      <span className="font-display text-[13px] font-bold text-[#111111]">
                        {z.mandal_name}
                      </span>
                      <span className="rounded border border-black/15 bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#514F4B]">
                        LGD {z.subdt_lgd}
                      </span>
                      {z.lgd_status === 'not_in_lgd' && (
                        <span className="rounded border border-[#FFAF00]/60 bg-[#FFE47A]/60 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#3B2B00]">
                          not_in_lgd
                        </span>
                      )}
                      {z.text_evidence.is_custom_override && (
                        <span className="rounded border border-[#111111] bg-[#111111] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#FFD02F]">
                          CUSTOM REPORT
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-[#514F4B]">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MapPin className="h-3 w-3 text-[#FA500F]" />
                        Pop {Math.round(z.population_2020).toLocaleString()} • {Math.round(z.density_per_km2).toLocaleString()}/km²
                      </span>
                      <span>•</span>
                      <span className="font-mono">
                        Cell: {z.imagery_evidence.cell_id}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <div className="flex items-center gap-1.5">
                      {flagged ? (
                        <span className="inline-flex items-center gap-1 rounded border border-[#E10500]/50 bg-[#FFF2EE] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#8F150B]">
                          <AlertTriangle className="h-3 w-3 text-[#E10500]" />
                          VERIFY FIRST
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-[#1C4E36]/30 bg-[#E3EFE8] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1C4E36]">
                          <CheckCircle2 className="h-3 w-3" />
                          {z.disagreement.status}
                        </span>
                      )}
                      <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[12px] font-bold text-[#FFD02F] tabular-nums">
                        {z.rank_score.toFixed(3)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px] text-[#514F4B] tabular-nums">
                      <span>Priority: {z.priority.toFixed(3)}</span>
                      {flagged && <span className="text-[#8F150B]">(×0.82)</span>}
                      <span>•</span>
                      <span title="Evidence-agreement heuristic, not calibrated probability">
                        Conf: {Math.round(z.confidence * 100)}% (uncal.)
                      </span>
                    </div>
                  </div>
                </div>

                {/* Contributions stacked bar summing to priority */}
                <div className="mt-2.5">
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-black/10">
                    <div
                      title={`Imagery contribution: +${z.contributions.imagery.toFixed(3)}`}
                      style={{ width: `${Math.min(100, imgPct)}%`, backgroundColor: '#FA500F' }}
                    />
                    <div
                      title={`Text contribution: +${z.contributions.text.toFixed(3)}`}
                      style={{ width: `${Math.min(100, txtPct)}%`, backgroundColor: '#FFAF00' }}
                    />
                    <div
                      title={`Context contribution: +${z.contributions.context.toFixed(3)}`}
                      style={{ width: `${Math.min(100, ctxPct)}%`, backgroundColor: '#111111' }}
                    />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#514F4B] tabular-nums">
                    <span>
                      Img {z.scores.imagery.toFixed(2)} (+{z.contributions.imagery.toFixed(3)}) + Txt{' '}
                      {z.scores.text.toFixed(2)} (+{z.contributions.text.toFixed(3)}) + Ctx{' '}
                      {z.scores.context.toFixed(2)} (+{z.contributions.context.toFixed(3)}) ={' '}
                      <strong className="text-[#111111]">{z.priority.toFixed(3)}</strong>
                    </span>
                    <span className={flagged ? 'font-bold text-[#8F150B]' : ''}>
                      |Img−Txt| = {z.disagreement.delta_imagery_text.toFixed(3)}
                    </span>
                  </div>
                </div>

                {flagged && (
                  <p className="mt-1.5 flex items-start gap-1.5 rounded border border-[#E10500]/30 bg-[#FFF2EE] px-2 py-1 text-[10px] text-[#7A180E]">
                    <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-[#E10500]" />
                    <span>
                      Disagreement flagged: |Imagery − Text| = {z.disagreement.delta_imagery_text.toFixed(3)} (&gt; 0.35).
                      Rank discounted 0.82× pending field inspection.
                    </span>
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
