export type NavRouteId =
  | 'overview'
  | 'live-map'
  | 'incidents'
  | 'disaster-events'
  | 'geographical-intelligence'
  | 'satellite-intelligence'
  | 'evidence-reports'
  | 'analytics'
  | 'ai-assessment'
  | 'copilot'
  | 'historical-analysis';

export interface NavItemConfig {
  id: NavRouteId;
  label: string;
  implementedInP04: boolean;
  plannedPrompt?: string;
  description: string;
}

export const COMMAND_CENTRE_NAV: NavItemConfig[] = [
  {
    id: 'overview',
    label: 'Overview',
    implementedInP04: true,
    description: 'Andhra Pradesh statewide disaster situation summary, map, and recent activity.',
  },
  {
    id: 'live-map',
    label: 'Live Situation Map',
    implementedInP04: true,
    description: 'Full-canvas MapLibre GL JS situational map with layers and coordinates.',
  },
  {
    id: 'incidents',
    label: 'Incidents',
    implementedInP04: true,
    description: 'Full incident listing, detail inspection, and status/verification workflows.',
  },
  {
    id: 'disaster-events',
    label: 'Disaster Events',
    implementedInP04: true,
    description: 'Disaster event listing, lifecycle, and linked incidents.',
  },
  {
    id: 'geographical-intelligence',
    label: 'Geographical Intelligence',
    implementedInP04: true,
    description: 'Andhra Pradesh District, Mandal, and Village navigation and inspection.',
  },
  {
    id: 'satellite-intelligence',
    label: 'Satellite Intelligence',
    implementedInP04: true,
    description: 'Sentinel-1 SAR & Sentinel-2 Optical catalogue, NDWI/MNDWI, and candidate flood extent.',
  },
  {
    id: 'evidence-reports',
    label: 'Evidence Inspection',
    implementedInP04: true,
    description: 'Multimodal evidence gallery, private signed media, and verification history.',
  },
  {
    id: 'analytics',
    label: 'Analytics & Reports',
    implementedInP04: true,
    description: 'Statewide analytics, date-range filtering, CSV export, and print reporting.',
  },
  {
    id: 'ai-assessment',
    label: 'AI Assessment',
    implementedInP04: true,
    description: 'Multimodal evidence fusion, separate confidence scoring, 30/25/25/20 priority, and human review.',
  },
  {
    id: 'copilot',
    label: 'Disaster Response Copilot',
    implementedInP04: true,
    description: 'Evidence-grounded AI Disaster Response Copilot.',
  },
  {
    id: 'historical-analysis',
    label: 'Historical Analysis',
    implementedInP04: false,
    plannedPrompt: 'P14',
    description: 'Temporal recovery monitoring and past event comparisons.',
  },
];
