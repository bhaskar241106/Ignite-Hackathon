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

// --- Environment Variable Validation ---

export interface RequiredEnvVars {
  // Frontend (Vite) - exposed to client bundle
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
  VITE_CARTO_API_KEY?: string;
  VITE_MAPLIBRE_STYLE_URL?: string;
  VITE_CESIUM_ION_ACCESS_TOKEN?: string;

  // Backend / Services - NEVER exposed to frontend
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_DB_URL?: string;

  // Processing services
  GEOSPATIAL_SERVICE_URL?: string;
  SATELLITE_SERVICE_URL?: string;
  ASSESSMENT_SERVICE_URL?: string;
  AI_SERVICE_URL?: string;
  INTERNAL_SERVICE_TOKEN?: string;

  // AI Copilot
  TRINETRA_LLM_PROVIDER?: string;
  TRINETRA_LLM_MODEL?: string;
  TRINETRA_LLM_BASE_URL?: string;
  GROQ_API_KEYS?: string;
}

export interface EnvValidationResult {
  valid: boolean;
  missing: string[];
  warnings: string[];
  config: Partial<RequiredEnvVars>;
}

/**
 * Validates all required environment variables for TRINETRA.
 * Fails fast with clear error messages for missing required variables.
 * Returns validation result with missing vars and warnings.
 */
export function validateEnvironment(
  env: Record<string, string | undefined>,
): EnvValidationResult {
  const missing: string[] = [];
  const warnings: string[] = [];
  const config: Partial<RequiredEnvVars> = {};

  // Required frontend variables (exposed to client)
  const requiredFrontend = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
  for (const key of requiredFrontend) {
    const value = env[key]?.trim();
    if (!value) {
      missing.push(key);
    } else {
      config[key as keyof RequiredEnvVars] = value;
    }
  }

  // Required backend variables (server-only)
  const requiredBackend = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'];
  for (const key of requiredBackend) {
    const value = env[key]?.trim();
    if (!value) {
      missing.push(key);
    } else {
      config[key as keyof RequiredEnvVars] = value;
    }
  }

  // Optional but recommended frontend variables
  const optionalFrontend = [
    'VITE_CARTO_API_KEY',
    'VITE_MAPLIBRE_STYLE_URL',
    'VITE_CESIUM_ION_ACCESS_TOKEN',
  ];
  for (const key of optionalFrontend) {
    const value = env[key]?.trim();
    if (!value) {
      warnings.push(`Optional frontend variable not set: ${key}`);
    } else {
      config[key as keyof RequiredEnvVars] = value;
    }
  }

  // Optional backend variables
  const optionalBackend = [
    'SUPABASE_DB_URL',
    'GEOSPATIAL_SERVICE_URL',
    'SATELLITE_SERVICE_URL',
    'ASSESSMENT_SERVICE_URL',
    'AI_SERVICE_URL',
    'INTERNAL_SERVICE_TOKEN',
    'TRINETRA_LLM_PROVIDER',
    'TRINETRA_LLM_MODEL',
    'TRINETRA_LLM_BASE_URL',
    'GROQ_API_KEYS',
  ];
  for (const key of optionalBackend) {
    const value = env[key]?.trim();
    if (value) {
      config[key as keyof RequiredEnvVars] = value;
    }
  }

  // Validate URL formats if provided
  if (config.VITE_SUPABASE_URL && !isValidUrl(config.VITE_SUPABASE_URL)) {
    warnings.push('VITE_SUPABASE_URL does not appear to be a valid URL');
  }
  if (config.SUPABASE_URL && !isValidUrl(config.SUPABASE_URL)) {
    warnings.push('SUPABASE_URL does not appear to be a valid URL');
  }
  if (config.VITE_MAPLIBRE_STYLE_URL && !isValidUrl(config.VITE_MAPLIBRE_STYLE_URL)) {
    warnings.push('VITE_MAPLIBRE_STYLE_URL does not appear to be a valid URL');
  }
  if (config.TRINETRA_LLM_BASE_URL && !isValidUrl(config.TRINETRA_LLM_BASE_URL)) {
    warnings.push('TRINETRA_LLM_BASE_URL does not appear to be a valid URL');
  }

  // Check for placeholder values
  const placeholderPatterns = [
    'your-',
    'replace-with-',
    'example.com',
    'localhost',
    'your-project-ref',
  ];
  for (const [key, value] of Object.entries(config)) {
    if (value && placeholderPatterns.some((p) => value.toLowerCase().includes(p))) {
      warnings.push(`${key} appears to contain a placeholder value: ${value}`);
    }
  }

  return {
    valid: missing.length === 0,
    missing,
    warnings,
    config,
  };
}

/**
 * Validates environment and throws on missing required variables.
 * Use this at application startup for fail-fast behavior.
 */
export function validateEnvironmentOrThrow(
  env: Record<string, string | undefined>,
): RequiredEnvVars {
  const result = validateEnvironment(env);

  if (!result.valid) {
    const msg = [
      'Environment validation failed. Missing required variables:',
      ...result.missing.map((m) => `  - ${m}`),
      '',
      'Please check your .env.local (frontend) or deployment environment configuration.',
      'See .env.example for required variables template.',
    ].join('\n');
    throw new Error(msg);
  }

  if (result.warnings.length > 0) {
    console.warn('[TRINETRA] Environment warnings:', result.warnings.join('; '));
  }

  return result.config as RequiredEnvVars;
}

function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}
