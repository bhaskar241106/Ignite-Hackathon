/**
 * @trinetra/configuration
 * Shared constants, coordinate reference systems, module identifiers,
 * and environment validation helpers for TRINETRA.
 */

export const CRS = {
  /** Storage & API interchange (WGS 84) */
  STORAGE: 'EPSG:4326',
  /** Metric area/distance calculations in Andhra Pradesh (WGS 84 / UTM Zone 44N) */
  ANDHRA_PRADESH_METRIC: 'EPSG:32644',
} as const;

export const INITIAL_PRIORITY_WEIGHTS = {
  humanExposure: 0.30,
  infrastructureImpact: 0.25,
  hazardSeverity: 0.25,
  accessDifficulty: 0.20,
} as const;

export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  DUPLICATE_IGNORED: 'DUPLICATE_IGNORED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface PublicSupabaseConfig {
  url: string;
  anonKey: string;
}

/**
 * Validates and extracts public Supabase client configuration.
 * Never reads or exposes service-role keys.
 */
export function getPublicSupabaseConfig(
  env: Record<string, string | undefined>,
): PublicSupabaseConfig {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();

  if (!url) {
    throw new Error('Missing required environment variable: VITE_SUPABASE_URL');
  }
  if (!anonKey) {
    throw new Error('Missing required environment variable: VITE_SUPABASE_ANON_KEY');
  }

  return { url, anonKey };
}
