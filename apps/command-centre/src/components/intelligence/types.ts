import type { SatelliteProductRecord } from '@trinetra/api-client';
import type { ObservationFilter } from '@trinetra/shared-ui';

export type ComparisonMode =
  | 'before_during'
  | 'during_after'
  | 'before_after'
  | 'year_to_year'
  | 'month_to_month'
  | 'seasonal_baseline';

export type VisualMode = 'side_by_side' | 'swipe' | 'change_detection' | 'flood_extent';

export type ModalityType = 'satellite' | 'field_report' | 'weather' | 'exposure' | 'social' | string;

export interface ModalityEvidence {
  id: string;
  modality: ModalityType;
  title: string;
  description: string;
  confidence: number;
  source: string;
  timestamp: string;
  properties: Record<string, unknown>;
  verified: boolean;
}

export interface ModalityDisagreement {
  id: string;
  modalityA: ModalityType;
  modalityB: ModalityType;
  description: string;
  severity: 'high' | 'medium' | 'low';
  resolution?: string;
}

export interface GroundTruthComparison {
  locationId: string;
  predictedSeverity: string;
  groundTruthSeverity: string;
  precision?: number;
  recall?: number;
  agreement?: boolean;
  notes?: string;
}

export interface DisasterLocation {
  id: string;
  name: string;
  type: 'disaster_hit' | 'landmark' | string;
  district: string;
  lat: number;
  lng: number;
  disasterEvent?: string;
  severity?: string;
  description?: string;
}

export const COMPARISON_MODES: Array<{ id: ComparisonMode; label: string }> = [
  { id: 'before_during', label: 'Before vs During Disaster' },
  { id: 'during_after', label: 'During vs After Disaster' },
  { id: 'before_after', label: 'Before vs After Disaster' },
  { id: 'year_to_year', label: 'Year-to-Year' },
  { id: 'month_to_month', label: 'Month-to-Month' },
  { id: 'seasonal_baseline', label: 'Seasonal Baseline' },
];

export const MODALITY_COLORS: Record<string, string> = {
  satellite: 'bg-[#1769E0]',
  field_report: 'bg-[#159B68]',
  weather: 'bg-[#E9A23B]',
  exposure: 'bg-[#DC4545]',
  social: 'bg-[#8B5CF6]',
};

export const MODALITY_ICONS: Record<string, string> = {
  satellite: 'Satellite',
  field_report: 'MapPin',
  weather: 'CloudRain',
  exposure: 'Users',
  social: 'MessageSquare',
};

export function filterScenes(
  products: SatelliteProductRecord[],
  filter: ObservationFilter,
): SatelliteProductRecord[] {
  return products.filter((p) => {
    if (filter.mission !== 'ALL' && p.mission !== filter.mission) return false;
    const dt = new Date(p.acquisition_time);
    const yyyy = String(dt.getUTCFullYear());
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    if (filter.year !== 'ALL' && yyyy !== filter.year) return false;
    if (filter.month !== 'ALL' && mm !== filter.month) return false;
    if (p.mission === 'Sentinel-2' && (p.cloud_cover_pct ?? 0) > filter.maxCloudPct) return false;
    return true;
  });
}
