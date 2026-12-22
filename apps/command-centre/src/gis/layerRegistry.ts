export type LayerCategory = 'initial' | 'planned_future';
export type LayerStatus = 'ready' | 'awaiting_data' | 'planned';
export type LayerGeometryType = 'fill' | 'line' | 'symbol' | 'circle' | 'raster';

export interface GisLayerDefinition {
  id: string;
  displayName: string;
  dataSource: string;
  visible: boolean;
  layerType: LayerGeometryType;
  category: LayerCategory;
  status: LayerStatus;
  minZoom?: number;
  maxZoom?: number;
  style: {
    color: string;
    opacity: number;
    lineWidth?: number;
  };
}

export const AP_OVERVIEW_VIEWPORT = {
  center: [79.74, 15.91] as [number, number],
  zoom: 6.3,
  minZoom: 5,
  maxZoom: 18,
} as const;

export const INITIAL_AND_PLANNED_LAYERS: GisLayerDefinition[] = [
  // Initial Administrative Layers (P03)
  {
    id: 'ap-state-boundary',
    displayName: 'Andhra Pradesh State Boundary',
    dataSource: 'Supabase PostGIS (states)',
    visible: true,
    layerType: 'line',
    category: 'initial',
    status: 'awaiting_data',
    style: { color: '#38bdf8', opacity: 0.9, lineWidth: 2.5 },
  },
  {
    id: 'ap-district-boundaries',
    displayName: 'District Boundaries',
    dataSource: 'Supabase PostGIS (districts)',
    visible: true,
    layerType: 'fill',
    category: 'initial',
    status: 'awaiting_data',
    minZoom: 5,
    style: { color: '#0ea5e9', opacity: 0.12, lineWidth: 1.5 },
  },
  {
    id: 'ap-mandal-boundaries',
    displayName: 'Mandal Boundaries',
    dataSource: 'Supabase PostGIS (mandals)',
    visible: false,
    layerType: 'line',
    category: 'initial',
    status: 'awaiting_data',
    minZoom: 8,
    style: { color: '#f59e0b', opacity: 0.75, lineWidth: 1 },
  },
  {
    id: 'ap-village-boundaries',
    displayName: 'Village Boundaries',
    dataSource: 'Supabase PostGIS (villages)',
    visible: false,
    layerType: 'line',
    category: 'initial',
    status: 'awaiting_data',
    minZoom: 11,
    style: { color: '#a3e635', opacity: 0.65, lineWidth: 0.75 },
  },
  {
    id: 'ap-admin-labels',
    displayName: 'Administrative Labels',
    dataSource: 'Supabase PostGIS',
    visible: true,
    layerType: 'symbol',
    category: 'initial',
    status: 'ready',
    style: { color: '#f8fafc', opacity: 0.95 },
  },

  // Planned Extensible Future Layers (P04–P10 — no fabricated features)
  {
    id: 'future-roads',
    displayName: 'Roads',
    dataSource: 'OpenStreetMap / AP State GIS (Planned)',
    visible: false,
    layerType: 'line',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#94a3b8', opacity: 0.8 },
  },
  {
    id: 'future-bridges',
    displayName: 'Bridges',
    dataSource: 'AP Infrastructure Registry (Planned)',
    visible: false,
    layerType: 'circle',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#fb923c', opacity: 0.9 },
  },
  {
    id: 'future-hospitals',
    displayName: 'Hospitals',
    dataSource: 'Health Facility Registry (Planned)',
    visible: false,
    layerType: 'circle',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#ef4444', opacity: 0.9 },
  },
  {
    id: 'future-schools',
    displayName: 'Schools',
    dataSource: 'Education Facility Registry (Planned)',
    visible: false,
    layerType: 'circle',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#eab308', opacity: 0.85 },
  },
  {
    id: 'future-shelters',
    displayName: 'Emergency Shelters',
    dataSource: 'APSDMA Shelter Registry (Planned)',
    visible: false,
    layerType: 'circle',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#22c55e', opacity: 0.9 },
  },
  {
    id: 'future-rivers',
    displayName: 'Rivers',
    dataSource: 'Hydrology Dataset (Planned)',
    visible: false,
    layerType: 'line',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#0284c7', opacity: 0.85 },
  },
  {
    id: 'future-lakes',
    displayName: 'Lakes & Water Bodies',
    dataSource: 'Hydrology Dataset (Planned)',
    visible: false,
    layerType: 'fill',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#0369a1', opacity: 0.5 },
  },
  {
    id: 'future-buildings',
    displayName: 'Buildings',
    dataSource: 'Microsoft Global Building Footprints (Planned)',
    visible: false,
    layerType: 'fill',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#64748b', opacity: 0.5 },
  },
  {
    id: 'future-population-density',
    displayName: 'Population Density',
    dataSource: 'WorldPop (Planned)',
    visible: false,
    layerType: 'raster',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#a855f7', opacity: 0.6 },
  },
  {
    id: 'future-flood-extent',
    displayName: 'Flood Extent',
    dataSource: 'Sentinel-1 / Satellite Service (Planned)',
    visible: false,
    layerType: 'fill',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#2563eb', opacity: 0.45 },
  },
  {
    id: 'future-satellite-imagery',
    displayName: 'Satellite Imagery',
    dataSource: 'Sentinel-2 / ISRO Bhuvan (Planned)',
    visible: false,
    layerType: 'raster',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#ffffff', opacity: 0.85 },
  },
  {
    id: 'future-field-incidents',
    displayName: 'Field Incidents',
    dataSource: 'Supabase Realtime (incidents) (Planned)',
    visible: false,
    layerType: 'circle',
    category: 'planned_future',
    status: 'planned',
    style: { color: '#f43f5e', opacity: 0.95 },
  },
];
