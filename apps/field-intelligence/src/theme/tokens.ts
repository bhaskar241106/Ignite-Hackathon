export const FIELD_THEME = {
  bg: '#020617',
  surface: '#0f172a',
  surfaceAlt: '#1e293b',
  border: '#334155',
  text: '#f8fafc',
  textMuted: '#94a3b8',
  primary: '#0284c7',
  primaryText: '#ffffff',
  danger: '#e11d48',
  warning: '#d97706',
  success: '#16a34a',
} as const;

export const SEVERITY_COLORS: Record<string, string> = {
  critical: '#e11d48',
  high: '#ea580c',
  moderate: '#d97706',
  low: '#475569',
};
