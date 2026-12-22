export type NavRouteId =
  | 'overview'
  | 'live-map'
  | 'geographical-intelligence'
  | 'satellite-intelligence'
  | 'evidence-reports'
  | 'analytics'
  | 'ai-assessment'
  | 'copilot'
  | 'map-3d'
  | 'dam-break'
  | 'flash-flood'
  | 'heatwave'
  | 'rainfall-ews'
  | 'urban-flood'
  | 'landslide'
  | 'historical-analysis'
  | 'disaster-intelligence';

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
    id: 'map-3d',
    label: '3D Map (Andhra Pradesh)',
    implementedInP04: true,
    description: 'Cesium 3D GIS terrain, districts, facilities & disaster fly-to view.',
  },
  {
    id: 'dam-break',
    label: 'Dam Break & Inundation',
    implementedInP04: true,
    description: 'Reservoir breach scenarios, downstream inundation & evacuation zones.',
  },
  {
    id: 'flash-flood',
    label: 'Flash Flood Intelligence',
    implementedInP04: true,
    description: 'Hilly & agency watersheds: rainfall, soil moisture & slope.',
  },
  {
    id: 'heatwave',
    label: 'Heatwave & Thermal Stress',
    implementedInP04: true,
    description: 'APSDMA 28-district baseline + live Open-Meteo heat index & advisories.',
  },
  {
    id: 'rainfall-ews',
    label: 'Rainfall & Inundation EWS',
    implementedInP04: true,
    description: 'Live RainViewer radar playback + 72h forecast & IMD thresholds.',
  },
  {
    id: 'urban-flood',
    label: 'Urban Flood Nowcasting',
    implementedInP04: true,
    description: 'Street-level drainage analysis, flooded roads & safe emergency routes.',
  },
  {
    id: 'landslide',
    label: 'Landslide Risk Monitor',
    implementedInP04: true,
    description: 'Ghat & slope susceptibility, soil saturation & field observations.',
  },
  {
    id: 'historical-analysis',
    label: 'Historical Analysis',
    implementedInP04: false,
    plannedPrompt: 'P14',
    description: 'Temporal recovery monitoring and past event comparisons.',
  },
  {
    id: 'disaster-intelligence',
    label: 'Disaster Intelligence',
    implementedInP04: true,
    description: 'Multimodal disaster intelligence: satellite + field + weather + population + infrastructure. Priority-ranked response list with evidence traceability, modality disagreements, and ground truth validation.',
  },
];
