import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FusionPanel } from '../src/components/fusion/FusionPanel';

const MOCK_ZONE_URBAN = {
  rank: 1,
  unfiltered_rank: 1,
  zone_id: 'vzg-4867',
  mandal_name: 'Visakhapatnam (Urban)',
  subdt_lgd: 4867,
  dist_lgd: 520,
  district_name: 'Visakhapatnam',
  lgd_status: 'not_in_lgd',
  lgd_date: '2026-12-06',
  centroid: { lon: 83.28, lat: 17.72 },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [83.2, 17.68],
        [83.35, 17.68],
        [83.35, 17.76],
        [83.2, 17.76],
        [83.2, 17.68],
      ],
    ],
  },
  population_2020: 757553,
  area_km2: 108.33,
  density_per_km2: 6993,
  worldpop_pixels: 120,
  scores: { imagery: 1.0, text: 0.992, context: 1.0 },
  contributions: { imagery: 0.5, text: 0.2976, context: 0.2 },
  priority: 0.9976,
  rank_score: 0.9976,
  confidence: 0.94,
  confidence_breakdown: {
    active_modalities: 3,
    coverage_factor: 1,
    mean_pairwise_diff: 0.005,
    agreement_factor: 0.995,
    disagreement_penalty: 0,
    is_calibrated_probability: false as const,
    note: 'Evidence-agreement heuristic only; not a calibrated probability.',
  },
  is_calibrated_probability: false as const,
  disagreement: {
    flagged: false,
    status: 'CORROBORATED',
    delta_imagery_text: 0.008,
    threshold: 0.35,
    penalty_multiplier: 1,
  },
  explanation: 'Priority 0.998 driven by imagery (+0.500). Human verification required.',
  imagery_evidence: {
    cell_id: 'santa-rosa-sw',
    hero_pair_id: 'santa-rosa',
    hero_title: 'Santa Rosa Wildfire (USA)',
    quadrant: 'SW',
    crop_box: [0, 512, 512, 1024],
    width: 512,
    height: 512,
    inference_ms: 42.1,
    pixel_counts: {
      background: 190000,
      no_damage: 100,
      minor_damage: 200,
      major_damage: 500,
      destroyed: 71344,
    },
    building_pixels: 72144,
    image_score: 1.0,
    pre_data_uri: 'data:image/png;base64,iVBORw0KGgo=',
    post_data_uri: 'data:image/png;base64,iVBORw0KGgo=',
    overlay_data_uri: 'data:image/png;base64,iVBORw0KGgo=',
    mapping_note: 'Proxy imagery cell santa-rosa-sw mapped to Visakhapatnam (Urban).',
  },
  text_evidence: {
    humaid_test_row_index: 42,
    class_label: 'infrastructure_and_utility_damage',
    tweet_text: 'Major bridge and power line damage reported.',
    text_score: 0.992,
    top_terms: [{ term: 'damage', tfidf: 0.41, coef: 3.2, contribution: 1.312 }],
    mapping_note: 'Held-out HumAID test row #42.',
  },
  context_evidence: {
    population_2020: 757553,
    area_km2: 108.33,
    density_per_km2: 6993,
    context_score: 1.0,
    formula: '0.45*(pop/max_pop) + 0.55*(log1p(density)/max_log1p_density)',
  },
  named_reference: {
    reference_name: 'visakhapatnam_proxy_reference_v1',
    proxy_severity_score: 0.998,
    is_high_priority_reference: true,
    note: 'Proxy reference',
  },
};

const MOCK_ZONE_DISAGREE = {
  ...MOCK_ZONE_URBAN,
  rank: 2,
  unfiltered_rank: 2,
  zone_id: 'vzg-4868',
  mandal_name: 'Pedagantyada',
  subdt_lgd: 4868,
  lgd_status: 'current',
  population_2020: 117081,
  area_km2: 87.47,
  density_per_km2: 1338,
  scores: { imagery: 0.05, text: 0.991, context: 0.517 },
  contributions: { imagery: 0.025, text: 0.2973, context: 0.1034 },
  priority: 0.4257,
  rank_score: 0.3491,
  confidence: 0.41,
  disagreement: {
    flagged: true,
    status: 'VERIFY FIRST',
    delta_imagery_text: 0.941,
    threshold: 0.35,
    penalty_multiplier: 0.82,
  },
  explanation: 'VERIFY FIRST: Imagery score (0.050) and Text urgency (0.991) diverge by 0.941 (> 0.35).',
  imagery_evidence: {
    ...MOCK_ZONE_URBAN.imagery_evidence,
    cell_id: 'palu-sw',
    image_score: 0.05,
  },
};

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/ranking')) {
        const reqBody = init?.body ? JSON.parse(String(init.body)) : {};
        const disOnly = Boolean(reqBody.disagreements_only);
        const zones = disOnly ? [MOCK_ZONE_DISAGREE] : [MOCK_ZONE_URBAN, MOCK_ZONE_DISAGREE];
        return new Response(
          JSON.stringify({
            ok: true,
            formula: 'Priority = 0.50*Imagery + 0.30*Text + 0.20*Context',
            normalized_weights: { imagery: 0.5, text: 0.3, context: 0.2 },
            enabled_modalities: reqBody.enabled ?? { imagery: true, text: true, context: true },
            filters: { min_confidence: reqBody.min_confidence ?? 0, disagreements_only: disOnly },
            total_zones: 2,
            filtered_zones: zones.length,
            disagreement_count: 1,
            zones,
            all_zones_count: 2,
            disclaimers: {
              human_verification_required: true,
              confidence_is_calibrated: false,
              team_trained_claim: false,
              live_feed_claim: false,
              field_validated_claim: false,
              zone_mapping_summary: 'Documented benchmark proxy mapping.',
            },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/ablation')) {
        return new Response(
          JSON.stringify({
            ok: true,
            reference_name: 'visakhapatnam_proxy_reference_v1',
            reference_note: 'Named proxy reference.',
            threshold: 0.34,
            variants: [
              { variant: 'imagery', label: 'Imagery Only', weights: { imagery: 1, text: 0, context: 0 }, precision: 0.8, recall: 0.8, f1: 0.8, spearman: 0.78, top_zone: 'Visakhapatnam (Urban)' },
              { variant: 'fused', label: 'Fused Multimodal', weights: { imagery: 0.5, text: 0.3, context: 0.2 }, precision: 1.0, recall: 1.0, f1: 1.0, spearman: 1.0, top_zone: 'Visakhapatnam (Urban)' },
            ],
            humaid_held_out: { precision: 0.8789, recall: 0.8511, f1: 0.8648, accuracy: 0.85, roc_auc: 0.9262, positive_support: 8666, negative_support: 6494, confusion_matrix: { tn: 5500, fp: 994, fn: 1290, tp: 7376 } },
            humaid_model_type: 'TfidfVectorizer + LogisticRegression (PyTorch CUDA L-BFGS)',
            humaid_test_rows: 15160,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/reports')) {
        return new Response(
          JSON.stringify({
            ok: true,
            inference: {
              text: 'Urgent rescue needed',
              text_score: 0.9412,
              predicted_urgent: true,
              matched_features: 3,
              telugu_script_detected: false,
              top_terms: [{ term: 'rescue', tfidf: 0.5, coef: 4.1, contribution: 2.05, direction: 'urgent' }],
              model_info: 'TfidfVectorizer + LogisticRegression',
              disclaimer: 'Human verification required.',
            },
            zone_preview: null,
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/sources')) {
        return new Response(
          JSON.stringify({
            ok: true,
            generated_at: '2026-12-23T00:00:00Z',
            sources: [
              {
                id: 'damage-spotter-onnx',
                name: 'damage-spotter ONNX',
                url: 'https://huggingface.co/Ghongha007/damage-spotter-siamunet/resolve/main/damage_int8.onnx',
                licence: 'CC-BY-NC-SA-4.0',
                size_bytes: 25729548,
                sha256: 'b45433b5df2ea5ba46ea53bfa7e08ef4e5eb33fe0a0aa6938d682a92f61ef1cc',
                date: '2026-12-23',
                fetched_at: '2026-12-23T00:00:00Z',
                role: 'ONNX',
                limitations: 'Non-commercial',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/audit')) {
        return new Response(
          JSON.stringify({
            ok: true,
            generated_at: '2026-12-23T00:00:00Z',
            gpu_device: 'NVIDIA GeForce RTX 4060 Laptop GPU',
            claims_boundary: {
              team_trained: false,
              live_feed: false,
              field_validated: false,
              human_verification_required: true,
              confidence_is_calibrated: false,
              statement: 'No team-trained, live-feed, or field-validated claims.',
            },
            ps4_limitations: Array.from({ length: 9 }, (_, idx) => ({
              id: `L${idx + 1}`,
              title: `Limitation ${idx + 1}`,
              detail: 'Documented constraint.',
            })),
            onnx_runtime: {
              providers: ['CUDAExecutionProvider', 'CPUExecutionProvider'],
              gpu_device: 'NVIDIA GeForce RTX 4060 Laptop GPU',
              formula: 'imageScore=(0.25*minor+0.6*major+1.0*destroyed)/building_pixels',
              hero_pairs: [],
            },
            humaid_summary: {
              model_type: 'TfidfVectorizer + LogisticRegression',
              gpu_device: 'NVIDIA GeForce RTX 4060 Laptop GPU',
              train_rows: 53531,
              test_rows: 15160,
              urgent_labels: [],
              held_out_metrics: { precision: 0.8789, recall: 0.8511, f1: 0.8648, accuracy: 0.85, roc_auc: 0.9262, positive_support: 8666, negative_support: 6494, confusion_matrix: { tn: 5500, fp: 994, fn: 1290, tp: 7376 } },
              top_positive_terms: [],
              top_negative_terms: [],
            },
            zone_mappings: [],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('FusionPanel shared dashboard space', () => {
  it('renders 3D extruded SVG fallback, ranked mandals, VERIFY FIRST badge, live report scoring, and PS4 audit tabs', async () => {
    render(<FusionPanel />);

    expect(await screen.findByText(/Priority-Ranked Visakhapatnam Mandals \(2\)/i)).toBeTruthy();
    expect(screen.getByTestId('fusion-extruded-svg')).toBeTruthy();
    expect(screen.getAllByText(/VERIFY FIRST/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/NVIDIA GeForce RTX 4060 Laptop GPU/i)).toBeTruthy();

    // Test live judge report scoring
    const textarea = screen.getByLabelText('Judge report text input');
    fireEvent.change(textarea, { target: { value: 'Urgent rescue needed' } });
    fireEvent.click(screen.getByText('Score Text Only'));
    await waitFor(() => {
      expect(screen.getByText(/0\.9412/)).toBeTruthy();
    });

    // Test Ablation & Audit tabs
    fireEvent.click(screen.getByText('ONNX Hero Pairs & Ablation'));
    expect(await screen.findByText(/86\.5%/)).toBeTruthy();

    fireEvent.click(screen.getByText('Sources & PS4 Limitations (9)'));
    expect(await screen.findByText(/PS4 Required Limitations Disclosure \(9\)/i)).toBeTruthy();
  });
});
