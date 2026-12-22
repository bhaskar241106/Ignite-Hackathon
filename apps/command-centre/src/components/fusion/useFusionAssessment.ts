import { useCallback, useEffect, useState } from 'react';

export type ModalityKey = 'imagery' | 'text' | 'context';

export interface FusionWeights {
  imagery: number;
  text: number;
  context: number;
}

export interface FusionEnabled {
  imagery: boolean;
  text: boolean;
  context: boolean;
}

export interface TopTermItem {
  term: string;
  tfidf: number;
  coef: number;
  contribution: number;
  direction?: 'urgent' | 'non_urgent';
}

export interface FusionZone {
  rank: number;
  unfiltered_rank: number;
  zone_id: string;
  mandal_name: string;
  subdt_lgd: number;
  dist_lgd: number;
  district_name: string;
  lgd_status: string;
  lgd_date: string;
  centroid: { lon: number; lat: number };
  geometry: { type: string; coordinates: unknown };
  population_2020: number;
  area_km2: number;
  density_per_km2: number;
  worldpop_pixels: number;
  scores: { imagery: number; text: number; context: number };
  contributions: { imagery: number; text: number; context: number };
  priority: number;
  rank_score: number;
  confidence: number;
  confidence_breakdown: {
    active_modalities: number;
    coverage_factor: number;
    mean_pairwise_diff: number;
    agreement_factor: number;
    disagreement_penalty: number;
    is_calibrated_probability: false;
    note: string;
  };
  is_calibrated_probability: false;
  disagreement: {
    flagged: boolean;
    status: string;
    delta_imagery_text: number;
    threshold: number;
    penalty_multiplier: number;
  };
  explanation: string;
  imagery_evidence: {
    cell_id: string;
    hero_pair_id: string;
    hero_title: string;
    quadrant: string;
    crop_box: number[];
    width: number;
    height: number;
    inference_ms: number;
    pixel_counts: {
      background: number;
      no_damage: number;
      minor_damage: number;
      major_damage: number;
      destroyed: number;
    };
    building_pixels: number;
    image_score: number;
    pre_data_uri: string;
    post_data_uri: string;
    overlay_data_uri: string;
    mapping_note: string;
  };
  text_evidence: {
    humaid_test_row_index: number;
    class_label: string;
    tweet_text: string;
    text_score: number;
    top_terms: TopTermItem[];
    mapping_note: string;
    is_custom_override?: boolean;
  };
  context_evidence: {
    population_2020: number;
    area_km2: number;
    density_per_km2: number;
    context_score: number;
    formula: string;
  };
  named_reference: {
    reference_name: string;
    proxy_severity_score: number;
    is_high_priority_reference: boolean;
    note: string;
  };
}

export interface FusionRankingResponse {
  ok: boolean;
  formula: string;
  normalized_weights: FusionWeights;
  enabled_modalities: FusionEnabled;
  filters: {
    min_confidence: number;
    disagreements_only: boolean;
  };
  total_zones: number;
  filtered_zones: number;
  disagreement_count: number;
  zones: FusionZone[];
  all_zones_count: number;
  disclaimers: {
    human_verification_required: boolean;
    confidence_is_calibrated: boolean;
    team_trained_claim: boolean;
    live_feed_claim: boolean;
    field_validated_claim: boolean;
    zone_mapping_summary: string;
  };
}

export interface FusionReportInferenceResponse {
  ok: boolean;
  inference: {
    text: string;
    text_score: number;
    predicted_urgent: boolean;
    matched_features: number;
    telugu_script_detected: boolean;
    top_terms: TopTermItem[];
    model_info: string;
    disclaimer: string;
  };
  zone_preview: FusionZone | null;
}

export interface FusionAblationResponse {
  ok: boolean;
  reference_name: string;
  reference_note: string;
  threshold: number;
  variants: Array<{
    variant: string;
    label: string;
    weights: FusionWeights;
    precision: number;
    recall: number;
    f1: number;
    spearman: number;
    top_zone: string | null;
  }>;
  humaid_held_out: {
    precision: number;
    recall: number;
    f1: number;
    accuracy: number;
    roc_auc: number;
    positive_support: number;
    negative_support: number;
    confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
  };
  humaid_model_type: string;
  humaid_test_rows: number;
}

export interface FusionSourceRecord {
  id: string;
  name: string;
  url: string;
  licence: string;
  size_bytes: number;
  sha256: string;
  date: string;
  fetched_at: string;
  role: string;
  limitations: string;
}

export interface FusionSourcesResponse {
  ok: boolean;
  generated_at: string;
  sources: FusionSourceRecord[];
}

export interface FusionAuditResponse {
  ok: boolean;
  generated_at: string;
  gpu_device: string;
  claims_boundary: {
    team_trained: boolean;
    live_feed: boolean;
    field_validated: boolean;
    human_verification_required: boolean;
    confidence_is_calibrated: boolean;
    statement: string;
  };
  ps4_limitations: Array<{ id: string; title: string; detail: string }>;
  onnx_runtime: {
    providers: string[];
    gpu_device: string;
    formula: string;
    hero_pairs: Array<{
      id: string;
      title: string;
      width: number;
      height: number;
      inference_ms: number;
      building_pixels: number;
      pixel_counts: {
        background: number;
        no_damage: number;
        minor_damage: number;
        major_damage: number;
        destroyed: number;
      };
      image_score: number;
      pre_data_uri: string;
      post_data_uri: string;
      overlay_data_uri: string;
    }>;
  };
  humaid_summary: {
    model_type: string;
    gpu_device: string;
    train_rows: number;
    test_rows: number;
    urgent_labels: string[];
    held_out_metrics: FusionAblationResponse['humaid_held_out'];
    top_positive_terms: Array<{ term: string; coef: number }>;
    top_negative_terms: Array<{ term: string; coef: number }>;
  };
  zone_mappings: Array<{
    zone_id: string;
    mandal_name: string;
    subdt_lgd: number;
    lgd_status: string;
    imagery_cell_id: string;
    hero_pair_id: string;
    crop_box: number[];
    image_score: number;
    humaid_test_row_index: number;
    humaid_class_label: string;
    text_score: number;
    population_2020: number;
    density_per_km2: number;
    context_score: number;
  }>;
}

export const DEFAULT_FUSION_WEIGHTS: FusionWeights = {
  imagery: 0.5,
  text: 0.3,
  context: 0.2,
};

export const DEFAULT_FUSION_ENABLED: FusionEnabled = {
  imagery: true,
  text: true,
  context: true,
};

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody as { detail?: string }).detail || `HTTP ${res.status} on ${url}`);
  }
  return (await res.json()) as T;
}

export function useFusionAssessment() {
  const [weights, setWeights] = useState<FusionWeights>(DEFAULT_FUSION_WEIGHTS);
  const [enabled, setEnabled] = useState<FusionEnabled>(DEFAULT_FUSION_ENABLED);
  const [minConfidence, setMinConfidence] = useState<number>(0);
  const [disagreementsOnly, setDisagreementsOnly] = useState<boolean>(false);
  const [reportOverrides, setReportOverrides] = useState<Record<string, string>>({});
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);

  const [ranking, setRanking] = useState<FusionRankingResponse | null>(null);
  const [ablation, setAblation] = useState<FusionAblationResponse | null>(null);
  const [sources, setSources] = useState<FusionSourcesResponse | null>(null);
  const [audit, setAudit] = useState<FusionAuditResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const refreshRanking = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = {
        weights,
        enabled,
        min_confidence: minConfidence,
        disagreements_only: disagreementsOnly,
        report_overrides: reportOverrides,
      };
      const data = await apiJson<FusionRankingResponse>('/api/ranking', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setRanking(data);
      setSelectedZoneId((prev) => {
        if (prev && data.zones.some((z) => z.zone_id === prev)) return prev;
        return data.zones[0]?.zone_id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach TRINETRA Fusion API.');
    } finally {
      setLoading(false);
    }
  }, [weights, enabled, minConfidence, disagreementsOnly, reportOverrides]);

  const refreshAblation = useCallback(async () => {
    try {
      const data = await apiJson<FusionAblationResponse>('/api/ablation', {
        method: 'POST',
        body: JSON.stringify({ weights, enabled }),
      });
      setAblation(data);
    } catch {
      // Non-fatal if user hasn't opened ablation tab; surfaced via main error if needed
    }
  }, [weights, enabled]);

  const loadProvenance = useCallback(async () => {
    try {
      const [srcRes, audRes] = await Promise.all([
        apiJson<FusionSourcesResponse>('/api/sources'),
        apiJson<FusionAuditResponse>('/api/audit'),
      ]);
      setSources(srcRes);
      setAudit(audRes);
    } catch {
      // Handled gracefully in Sources & Audit tab
    }
  }, []);

  useEffect(() => {
    void refreshRanking();
  }, [refreshRanking]);

  useEffect(() => {
    void refreshAblation();
  }, [refreshAblation]);

  useEffect(() => {
    void loadProvenance();
  }, [loadProvenance]);

  const scoreReport = useCallback(
    async (text: string, zoneId?: string): Promise<FusionReportInferenceResponse> => {
      return apiJson<FusionReportInferenceResponse>('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ text, zone_id: zoneId ?? null, top_k: 8 }),
      });
    },
    [],
  );

  const applyReportToZone = useCallback((zoneId: string, text: string) => {
    setReportOverrides((prev) => ({ ...prev, [zoneId]: text }));
  }, []);

  const clearReportOverride = useCallback((zoneId: string) => {
    setReportOverrides((prev) => {
      const next = { ...prev };
      delete next[zoneId];
      return next;
    });
  }, []);

  const resetWeights = useCallback(() => {
    setWeights(DEFAULT_FUSION_WEIGHTS);
    setEnabled(DEFAULT_FUSION_ENABLED);
    setMinConfidence(0);
    setDisagreementsOnly(false);
  }, []);

  const exportCsv = useCallback(async () => {
    setExportStatus(null);
    const res = await fetch('/api/export/csv', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        weights,
        enabled,
        min_confidence: minConfidence,
        disagreements_only: disagreementsOnly,
        report_overrides: reportOverrides,
      }),
    });
    if (!res.ok) throw new Error(`CSV export failed (HTTP ${res.status})`);
    const text = await res.text();
    triggerDownload(`trinetra-fusion-ranking-${Date.now()}.csv`, text, 'text/csv;charset=utf-8;');
    setExportStatus('CSV exported from current dashboard state.');
  }, [weights, enabled, minConfidence, disagreementsOnly, reportOverrides]);

  const exportGeoJson = useCallback(async () => {
    setExportStatus(null);
    const res = await fetch('/api/export/geojson', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        weights,
        enabled,
        min_confidence: minConfidence,
        disagreements_only: disagreementsOnly,
        report_overrides: reportOverrides,
      }),
    });
    if (!res.ok) throw new Error(`GeoJSON export failed (HTTP ${res.status})`);
    const text = await res.text();
    triggerDownload(
      `trinetra-fusion-ranking-${Date.now()}.geojson`,
      text,
      'application/geo+json;charset=utf-8;',
    );
    setExportStatus('GeoJSON exported from current dashboard state.');
  }, [weights, enabled, minConfidence, disagreementsOnly, reportOverrides]);

  const selectedZone =
    ranking?.zones.find((z) => z.zone_id === selectedZoneId) ?? ranking?.zones[0] ?? null;

  return {
    weights,
    setWeights,
    enabled,
    setEnabled,
    minConfidence,
    setMinConfidence,
    disagreementsOnly,
    setDisagreementsOnly,
    reportOverrides,
    selectedZoneId: selectedZone?.zone_id ?? null,
    setSelectedZoneId,
    selectedZone,
    ranking,
    ablation,
    sources,
    audit,
    loading,
    error,
    exportStatus,
    refreshRanking,
    refreshAblation,
    scoreReport,
    applyReportToZone,
    clearReportOverride,
    resetWeights,
    exportCsv,
    exportGeoJson,
  };
}
