'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Columns2,
  Download,
  Eye,
  Globe2,
  Layers,
  MapPin,
  Minimize2,
  Satellite,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import type {
  AdminUnitRecord,
  FloodExtentResultRecord,
  GeoJsonFeatureCollection,
  SatelliteProcessingRunRecord,
  SatelliteProductRecord,
  TrinetraApiClient,
  WaterChangeResultRecord,
} from '@trinetra/api-client';
import { EmptyState, ErrorState, LoadingState, StatusBadge, ObservationSelector, type ObservationFilter } from '@trinetra/shared-ui';
import { INITIAL_AND_PLANNED_LAYERS, type GisLayerDefinition } from '../../gis/layerRegistry';
import { FusionPanel } from '../fusion/FusionPanel';
import { useFusionAssessment, type FusionZone } from '../fusion/useFusionAssessment';
import { TrinetraMap } from '../TrinetraMap';
import { Hero3DGisView, type FlyTo3DTarget } from './Hero3DGisView';
import { AP_DISTRICTS } from '../../utils/apDistricts';
import {
  filterScenes,
  type ComparisonMode,
  type VisualMode,
  type ModalityType,
  type ModalityEvidence,
  type ModalityDisagreement,
  type GroundTruthComparison,
  type DisasterLocation,
  COMPARISON_MODES,
  MODALITY_COLORS,
  MODALITY_ICONS,
} from './types';

async function loadSatelliteProducts(
  apiClient: TrinetraApiClient,
  mission?: 'Sentinel-1' | 'Sentinel-2',
): Promise<{ data: SatelliteProductRecord[] } | { error: string }> {
  const products: SatelliteProductRecord[] = [];
  let offset = 0;

  while (true) {
    const response = await apiClient.listSatelliteProducts({
      limit: 100,
      offset,
      ...(mission ? { mission } : {}),
    });
    if (!response.ok) return { error: response.error.message };

    products.push(...response.data);
    if (response.data.length < 100) return { data: products };
    offset += response.data.length;
  }
}

function downloadBlob(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================
// Disaster-hit locations + Raghu College only
// ============================================================

const DISASTER_LOCATIONS: DisasterLocation[] = [
  // Recent disaster-hit locations (Cyclone Michaung - Dec 2023, Floods - 2024)
  {
    id: 'kakinada-flood-2024',
    name: 'Kakinada Urban Flood Zone (2024)',
    type: 'disaster_hit',
    district: 'Kakinada',
    lat: 16.9891,
    lng: 82.2475,
    disasterEvent: 'Monsoon Floods 2024',
    severity: 'P1',
    description: 'Severe urban flooding in Kakinada district during 2024 monsoon season. Collectorate served as command hub.',
  },
  {
    id: 'eluru-cyclone-2023',
    name: 'Eluru Cyclone Impact Zone (Michaung 2023)',
    type: 'disaster_hit',
    district: 'Eluru',
    lat: 16.7107,
    lng: 81.1056,
    disasterEvent: 'Cyclone Michaung Dec 2023',
    severity: 'P1',
    description: 'Cyclone Michaung landfall impact zone with severe wind damage and storm surge.',
  },
  {
    id: 'vijayawada-flood-2024',
    name: 'Vijayawada Krishna River Floods (2024)',
    type: 'disaster_hit',
    district: 'NTR',
    lat: 16.5062,
    lng: 80.6480,
    disasterEvent: 'Krishna River Floods 2024',
    severity: 'P2',
    description: 'Major flooding along Krishna river affecting Vijayawada urban areas and surrounding villages.',
  },
  {
    id: 'visakhapatnam-cyclone-2023',
    name: 'Visakhapatnam Cyclone Damage (Michaung 2023)',
    type: 'disaster_hit',
    district: 'Visakhapatnam',
    lat: 17.6868,
    lng: 83.2185,
    disasterEvent: 'Cyclone Michaung Dec 2023',
    severity: 'P2',
    description: 'Coastal damage from Cyclone Michaung including infrastructure and port operations disruption.',
  },
  {
    id: 'ananthapuramu-drought-2024',
    name: 'Ananthapuramu Drought Affected Area (2024)',
    type: 'disaster_hit',
    district: 'Ananthapuramu',
    lat: 14.6819,
    lng: 77.6006,
    disasterEvent: 'Drought 2024',
    severity: 'P3',
    description: 'Severe drought conditions affecting agriculture and water supply in Rayalaseema region.',
  },
  {
    id: 'tirupati-flood-2023',
    name: 'Tirupati Flash Floods (Nov 2023)',
    type: 'disaster_hit',
    district: 'Tirupati',
    lat: 13.6288,
    lng: 79.4192,
    disasterEvent: 'Flash Floods Nov 2023',
    severity: 'P2',
    description: 'Flash flooding in temple town and surrounding areas affecting pilgrims and residents.',
  },
  // Raghu Engineering College - the only landmark
  {
    id: 'raghu-engineering-college',
    name: 'Raghu Engineering College',
    type: 'landmark',
    district: 'Vizianagaram',
    lat: 17.9936,
    lng: 83.41677,
    disasterEvent: undefined,
    severity: undefined,
    description: 'Raghu Engineering College 3D Campus (Dakamarri) - Reference landmark for 3D inspection',
  },
];

// ============================================================
// Mock multimodal evidence generation (in production, this comes from assessment service)
// ============================================================

function generateMockMultimodalEvidence(location: DisasterLocation): ModalityEvidence[] {
  const baseTime = new Date().toISOString();
  return [
    {
      id: `sat-${location.id}`,
      modality: 'satellite',
      title: 'Sentinel-1 SAR Flood Detection',
      description: 'SAR backscatter change detection showing inundation extent',
      confidence: 85,
      source: 'Copernicus Data Space / TRINETRA Satellite Service',
      timestamp: baseTime,
      properties: { water_class: 'flood_water', area_sq_km: 12.5 },
      verified: true,
    },
    {
      id: `field-${location.id}`,
      modality: 'field_report',
      title: 'Field Officer Report - Water Level',
      description: 'Ground verification: water level 1.2m above ground floor in residential areas',
      confidence: 92,
      source: 'APSDMA Field Officer - Incident TRN-2024-0456',
      timestamp: baseTime,
      properties: { water_depth_m: 1.2, affected_households: 340 },
      verified: true,
    },
    {
      id: `weather-${location.id}`,
      modality: 'weather',
      title: 'IMD Rainfall Observation',
      description: '245mm rainfall in 24 hours (extreme category)',
      confidence: 95,
      source: 'IMD AWS Station / Bhuvan Weather',
      timestamp: baseTime,
      properties: { rainfall_mm: 245, category: 'extreme' },
      verified: true,
    },
    {
      id: `pop-${location.id}`,
      modality: 'population',
      title: 'Population Exposure Estimate',
      description: 'Census 2011 + WorldPop 2020 projected exposure in flood zone',
      confidence: 70,
      source: 'Census 2011 / WorldPop / TRINETRA Geospatial Service',
      timestamp: baseTime,
      properties: { exposed_population: 12500, vulnerable_groups: 3200 },
      verified: false,
    },
    {
      id: `infra-${location.id}`,
      modality: 'infrastructure',
      title: 'Critical Infrastructure Impact',
      description: '2 hospitals, 5 schools, 3 power substations in inundation zone',
      confidence: 88,
      source: 'OSM / APSDMA Infrastructure Registry',
      timestamp: baseTime,
      properties: { hospitals: 2, schools: 5, power_substations: 3, roads_km: 45 },
      verified: true,
    },
    {
      id: `hist-${location.id}`,
      modality: 'historical',
      title: 'Historical Flood Comparison (2019, 2021)',
      description: 'Similar extent to 2019 event; 40% larger than 2021 baseline',
      confidence: 78,
      source: 'TRINETRA Historical Assessment / Satellite Archives',
      timestamp: baseTime,
      properties: { similar_events: ['2019-flood', '2021-flood'], extent_change_pct: 40 },
      verified: false,
    },
  ];
}

function calculatePriorityScore(modalities: ModalityEvidence[]): {
  priorityScore: number;
  humanExposure: number;
  infrastructureExposure: number;
  hazardSeverity: number;
  accessDifficulty: number;
} {
  // Weights: Human 30%, Infrastructure 25%, Hazard 25%, Access 20%
  const fieldReport = modalities.find(m => m.modality === 'field_report');
  const weather = modalities.find(m => m.modality === 'weather');
  const satellite = modalities.find(m => m.modality === 'satellite');
  const population = modalities.find(m => m.modality === 'population');
  const infrastructure = modalities.find(m => m.modality === 'infrastructure');

  const humanExposure = population ? Math.min(100, (population.properties.exposed_population as number || 0) / 200) : 50;
  const infrastructureExposure = infrastructure ? Math.min(100, ((infrastructure.properties.hospitals as number || 0) * 15 + (infrastructure.properties.schools as number || 0) * 5 + (infrastructure.properties.power_substations as number || 0) * 10)) : 50;
  const hazardSeverity = weather ? Math.min(100, (weather.properties.rainfall_mm as number || 0) / 3) : (satellite ? 75 : 50);
  const accessDifficulty = fieldReport ? Math.min(100, (fieldReport.properties.water_depth_m as number || 0) * 40) : 60;

  const priorityScore = Math.round(
    humanExposure * 0.30 +
    infrastructureExposure * 0.25 +
    hazardSeverity * 0.25 +
    accessDifficulty * 0.20
  );

  return { priorityScore, humanExposure, infrastructureExposure, hazardSeverity, accessDifficulty };
}

function detectDisagreements(modalities: ModalityEvidence[]): ModalityDisagreement[] {
  const disagreements: ModalityDisagreement[] = [];

  const satellite = modalities.find(m => m.modality === 'satellite');
  const field = modalities.find(m => m.modality === 'field_report');
  const population = modalities.find(m => m.modality === 'population');

  // Satellite vs Field disagreement on water extent
  if (satellite && field && Math.abs(satellite.confidence - field.confidence) > 20) {
    disagreements.push({
      modalities: ['satellite', 'field_report'],
      description: 'SAR detection shows 12.5 sq km inundation; field reports indicate deeper but more localized flooding',
      resolution: 'human_review',
      severity: 'medium',
    });
  }

  // Population estimate uncertainty
  if (population && population.confidence < 75) {
    disagreements.push({
      modalities: ['population', 'satellite'],
      description: 'Population exposure based on 2011 census projections; actual current population may differ significantly',
      resolution: 'flagged',
      severity: 'high',
    });
  }

  return disagreements;
}

export function DisasterIntelligence3DView({
  apiClient,
  districtBoundaryFc,
  fusionState: externalFusionState,
}: {
  apiClient: TrinetraApiClient | null;
  districts?: AdminUnitRecord[];
  districtBoundaryFc?: GeoJsonFeatureCollection | undefined;
  fusionState?: ReturnType<typeof useFusionAssessment>;
}) {
  const internalFusionState = useFusionAssessment();
  const fusionState = externalFusionState ?? internalFusionState;

  const [spaceMode, setSpaceMode] = useState<'fusion' | 'satellite'>('fusion');
  const [show3DView, setShow3DView] = useState(false);
  const [globeZone, setGlobeZone] = useState<FusionZone | null>(null);

  // Multimodal disaster intelligence state
  const [selectedLocation, setSelectedLocation] = useState<DisasterLocation>(DISASTER_LOCATIONS[0]);
  const [modalities, setModalities] = useState<ModalityEvidence[]>(() => generateMockMultimodalEvidence(DISASTER_LOCATIONS[0]));
  const [disagreements, setDisagreements] = useState<ModalityDisagreement[]>(() => detectDisagreements(generateMockMultimodalEvidence(DISASTER_LOCATIONS[0])));
  const [priorityScore, setPriorityScore] = useState(0);
  const [confidenceScore, setConfidenceScore] = useState(0);
  const [humanExposure, setHumanExposure] = useState(0);
  const [infrastructureExposure, setInfrastructureExposure] = useState(0);
  const [hazardSeverity, setHazardSeverity] = useState(0);
  const [accessDifficulty, setAccessDifficulty] = useState(0);
  const [confidenceFilter, setConfidenceFilter] = useState(0);

  // Recalculate when location changes
  useEffect(() => {
    const mods = generateMockMultimodalEvidence(selectedLocation);
    const scores = calculatePriorityScore(mods);
    const conf = Math.round(mods.reduce((sum, m) => sum + m.confidence, 0) / mods.length);
    const discs = detectDisagreements(mods);

    setModalities(mods);
    setDisagreements(discs);
    setPriorityScore(scores.priorityScore);
    setConfidenceScore(conf);
    setHumanExposure(scores.humanExposure);
    setInfrastructureExposure(scores.infrastructureExposure);
    setHazardSeverity(scores.hazardSeverity);
    setAccessDifficulty(scores.accessDifficulty);
  }, [selectedLocation]);

  // Satellite comparison studio state (backed by Supabase satellite catalog)
  const [missionFilter, setMissionFilter] = useState<'ALL' | 'Sentinel-1' | 'Sentinel-2'>('ALL');
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>('before_during');
  const initializedComparison = useRef(false);
  const [visualMode, setVisualMode] = useState<VisualMode>('side_by_side');
  const [swipePercent, setSwipePercent] = useState<number>(50);

  const [products, setProducts] = useState<SatelliteProductRecord[]>([]);
  const [floodExtents, setFloodExtents] = useState<FloodExtentResultRecord[]>([]);
  const [showS1Footprints, setShowS1Footprints] = useState(true);
  const [showS2Footprints, setShowS2Footprints] = useState(true);
  const [showFloodPolygons, setShowFloodPolygons] = useState(true);
  const [showHazardZones, setShowHazardZones] = useState(false);
  const [showExposureLayer, setShowExposureLayer] = useState(false);

  const [obsA, setObsA] = useState<ObservationFilter>({
    mission: 'ALL',
    year: 'ALL',
    month: 'ALL',
    maxCloudPct: 60,
    selectedId: '',
  });
  const [obsB, setObsB] = useState<ObservationFilter>({
    mission: 'ALL',
    year: 'ALL',
    month: 'ALL',
    maxCloudPct: 60,
    selectedId: '',
  });

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    for (const p of products) {
      years.add(String(new Date(p.acquisition_time).getUTCFullYear()));
    }
    return Array.from(years).sort().reverse();
  }, [products]);

  const scenesA = useMemo(() => filterScenes(products, obsA), [products, obsA]);
  const scenesB = useMemo(() => filterScenes(products, obsB), [products, obsB]);
  const activeSceneA = useMemo(
    () => scenesA.find((p) => p.id === obsA.selectedId) ?? scenesA[0] ?? null,
    [scenesA, obsA.selectedId],
  );
  const activeSceneB = useMemo(
    () => scenesB.find((p) => p.id === obsB.selectedId) ?? scenesB[0] ?? null,
    [scenesB, obsB.selectedId],
  );

  const activeZoneForGlobe = globeZone ?? fusionState.selectedZone;
  const pending3DTarget = useMemo<FlyTo3DTarget>(() => {
    if (activeZoneForGlobe) {
      return {
        id: activeZoneForGlobe.zone_id,
        name: `${activeZoneForGlobe.mandal_name} (rankScore ${activeZoneForGlobe.rank_score.toFixed(3)})`,
        kind: 'incident',
        lat: activeZoneForGlobe.centroid.lat,
        lng: activeZoneForGlobe.centroid.lon,
        altitude: 24000,
        districtName: activeZoneForGlobe.district_name,
        description: activeZoneForGlobe.explanation,
      };
    }
    return {
      id: 'visakhapatnam-district',
      name: 'Visakhapatnam District',
      kind: 'incident',
      lat: 17.6868,
      lng: 83.2185,
      altitude: 35000,
      districtName: 'Visakhapatnam',
      description: 'Visakhapatnam LGD District 520 (8 mandals)',
    };
  }, [activeZoneForGlobe]);

  const buildMapBoundaryData = useCallback(
    (sceneFilter?: SatelliteProductRecord | null): Record<string, GeoJsonFeatureCollection> => {
      const targetProducts = sceneFilter ? [sceneFilter] : products;
      return {
        'ap-state-boundary': { type: 'FeatureCollection', features: [] },
        'ap-district-boundaries': districtBoundaryFc ?? { type: 'FeatureCollection', features: [] },
        'satellite-s1-footprints': {
          type: 'FeatureCollection',
          features: showS1Footprints
            ? targetProducts
                .filter((p) => p.mission === 'Sentinel-1' && p.footprint)
                .map((p) => ({
                  type: 'Feature' as const,
                  id: p.id,
                  geometry: p.footprint as unknown as Record<string, unknown>,
                  properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
                }))
            : [],
        },
        'satellite-s2-footprints': {
          type: 'FeatureCollection',
          features: showS2Footprints
            ? targetProducts
                .filter((p) => p.mission === 'Sentinel-2' && p.footprint)
                .map((p) => ({
                  type: 'Feature' as const,
                  id: p.id,
                  geometry: p.footprint as unknown as Record<string, unknown>,
                  properties: { id: p.id, mission: p.mission, acquisition_time: p.acquisition_time },
                }))
            : [],
        },
        'satellite-flood-extents': {
          type: 'FeatureCollection',
          features: showFloodPolygons
            ? floodExtents
                .filter((f) => !sceneFilter || f.product_id === sceneFilter.id)
                .map((f) => ({
                  type: 'Feature' as const,
                  id: f.id,
                  geometry: f.geom as unknown as Record<string, unknown>,
                  properties: {
                    id: f.id,
                    water_class: f.water_class,
                    area_sq_km: f.area_sq_km,
                    observation_date: f.observation_date,
                  },
                }))
            : [],
        },
      };
    },
    [products, districtBoundaryFc, floodExtents, showS1Footprints, showS2Footprints, showFloodPolygons],
  );

  const boundaryData = buildMapBoundaryData();
  const boundaryDataA = buildMapBoundaryData(activeSceneA);
  const boundaryDataB = buildMapBoundaryData(activeSceneB);

  useEffect(() => {
    if (!apiClient) return;
    let cancelled = false;
    void Promise.all([
      loadSatelliteProducts(apiClient, missionFilter === 'ALL' ? undefined : missionFilter),
      apiClient.listSatelliteProcessingRuns({ limit: 20 }) as Promise<{ ok: boolean; data?: SatelliteProcessingRunRecord[] }>,
      apiClient.listFloodExtentResults({ limit: 20 }),
      apiClient.listWaterChangeResults({ limit: 20 }) as Promise<{ ok: boolean; data?: WaterChangeResultRecord[] }>,
    ])
      .then(([prodRes, , floodRes]) => {
        if (cancelled) return;
        if ('data' in prodRes) {
          setProducts(prodRes.data);
          const years = Array.from(
            new Set(prodRes.data.map((p) => String(new Date(p.acquisition_time).getUTCFullYear()))),
          ).sort((a, b) => Number(b) - Number(a));
          const currentYear = years[0] ?? 'ALL';
          const previousYear = years[1] ?? 'ALL';
          if (!initializedComparison.current) {
            setComparisonMode(years.length >= 2 ? 'year_to_year' : 'before_during');
            initializedComparison.current = true;
          }
          setObsA((prev) => {
            const year = prev.year === 'ALL' && years.length >= 2 ? previousYear : prev.year;
            const selected = filterScenes(prodRes.data, { ...prev, year, selectedId: '' })[0];
            return { ...prev, year, selectedId: selected?.id ?? '' };
          });
          setObsB((prev) => {
            const year = prev.year === 'ALL' && years.length >= 2 ? currentYear : prev.year;
            const selected = filterScenes(prodRes.data, { ...prev, year, selectedId: '' })[0];
            return { ...prev, year, selectedId: selected?.id ?? '' };
          });
        }
        if (floodRes.ok) setFloodExtents(floodRes.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apiClient, missionFilter]);

  // Export functions
  const handleExportAssessment = () => {
    const assessment = {
      location: selectedLocation,
      priorityScore,
      confidenceScore,
      humanExposure,
      infrastructureExposure,
      hazardSeverity,
      accessDifficulty,
      explanation: `Multimodal assessment combining ${modalities.length} evidence sources. Priority driven by ${humanExposure > 60 ? 'high human exposure' : hazardSeverity > 60 ? 'hazard severity' : 'balanced factors'}.`,
      modalities: modalities.map(m => ({
        modality: m.modality,
        title: m.title,
        confidence: m.confidence,
        verified: m.verified,
        source: m.source,
      })),
      disagreements,
      generatedAt: new Date().toISOString(),
    };
    downloadBlob(
      `trinetra-assessment-${selectedLocation.id}-${Date.now()}.json`,
      JSON.stringify(assessment, null, 2),
      'application/json'
    );
  };

  const handleExportPrioritizedList = () => {
    // Export all locations with their assessments sorted by priority
    const allAssessments = DISASTER_LOCATIONS.map(loc => {
      const mods = generateMockMultimodalEvidence(loc);
      const scores = calculatePriorityScore(mods);
      const conf = Math.round(mods.reduce((sum, m) => sum + m.confidence, 0) / mods.length);
      const discs = detectDisagreements(mods);
      return {
        ...loc,
        confidenceScore: conf,
        ...scores,
        modalityCount: mods.length,
        disagreementCount: discs.length,
      };
    }).filter(a => a.confidenceScore >= confidenceFilter)
      .sort((a, b) => b.priorityScore - a.priorityScore);

    const csv = [
      'location_id,location_name,type,district,disaster_event,severity,priority_score,confidence_score,human_exposure,infrastructure_exposure,hazard_severity,access_difficulty,modality_count,disagreement_count,lat,lng',
      ...allAssessments.map(a =>
        `${a.id},"${a.name}",${a.type},${a.district},"${a.disasterEvent || ''}",${a.severity || ''},${a.priorityScore},${a.confidenceScore},${a.humanExposure.toFixed(1)},${a.infrastructureExposure.toFixed(1)},${a.hazardSeverity.toFixed(1)},${a.accessDifficulty.toFixed(1)},${a.modalityCount},${a.disagreementCount},${a.lat},${a.lng}`
      )
    ].join('\n');
    downloadBlob(`trinetra-prioritized-response-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  return (
    <div className="flex h-full flex-col space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[#17243A]">
            <Target className="h-4.5 w-4.5 text-[#FA500F]" />
            <span>Multimodal Disaster Intelligence & Response Prioritisation</span>
          </h2>
          <p className="mt-0.5 text-[12px] text-[#64748B]">
            Real GPU ONNX damage-spotter + HumAID TF-IDF LogReg + Visakhapatnam LGD/WorldPop fusion alongside 3D GIS & Sentinel comparison.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-black/15 bg-[#FAF5EB] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setSpaceMode('fusion');
                setShow3DView(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                spaceMode === 'fusion' && !show3DView
                  ? 'bg-[#FFE47A] text-[#111111] shadow-[1px_1px_0_#111111]'
                  : 'text-[#514F4B] hover:text-[#111111]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Fusion Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSpaceMode('satellite');
                setShow3DView(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-semibold transition ${
                spaceMode === 'satellite' && !show3DView
                  ? 'bg-[#FFE47A] text-[#111111] shadow-[1px_1px_0_#111111]'
                  : 'text-[#514F4B] hover:text-[#111111]'
              }`}
            >
              <Satellite className="h-3.5 w-3.5" />
              <span>Satellite Comparison</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShow3DView((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition ${
              show3DView
                ? 'bg-[#111111] text-[#FFD02F]'
                : 'border border-black/20 bg-white text-[#111111] hover:bg-[#FFE47A]'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5" />
            <span>{show3DView ? 'Exit 3D Globe' : 'Cesium 3D Globe'}</span>
          </button>
        </div>
      </div>

      {show3DView ? (
        <div className="relative min-h-[560px] flex-1">
          <Hero3DGisView
            mode="state"
            pendingFlyTo={pending3DTarget}
            incidents={[]}
            isNetworkOnline={true}
            className="h-full"
          />
          <div className="absolute right-4 bottom-4 left-4 flex justify-center">
            <button
              type="button"
              onClick={() => setShow3DView(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-black/20 bg-white/95 px-4 py-2 text-sm font-semibold text-[#111111] shadow-lg backdrop-blur hover:bg-[#FFE47A]"
            >
              <Minimize2 className="h-4 w-4" />
              Return to Multimodal Fusion Workspace
            </button>
          </div>
        </div>
      ) : spaceMode === 'fusion' ? (
        <FusionPanel
          fusionState={fusionState}
          onFlyTo3DGlobe={(zone) => {
            setGlobeZone(zone);
            setShow3DView(true);
          }}
        />
      ) : (
        <div className="space-y-4">
          {/* Multimodal Disaster Intelligence Panel */}
          <section
            aria-label="Multimodal Disaster Intelligence"
            className="rounded-xl border border-[#DFE7F0] bg-white p-4 shadow-[0_1px_2px_rgba(23,36,58,0.04)]"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <Target className="h-5 w-5 text-[#FA500F]" />
                  <h3 className="text-[15px] font-semibold text-[#17243A]">Disaster Intelligence</h3>
                </div>
                <select
                  value={selectedLocation.id}
                  onChange={(e) => setSelectedLocation(DISASTER_LOCATIONS.find(l => l.id === e.target.value)!)}
                  className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-3 py-1.5 text-[13px] font-medium text-[#17243A]"
                >
                  {DISASTER_LOCATIONS.map(loc => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} {loc.severity ? `(${loc.severity})` : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportAssessment}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC]"
                >
                  <Download className="h-4 w-4" />
                  Export Assessment (JSON)
                </button>
                <button
                  onClick={handleExportPrioritizedList}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DFE7F0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#17243A] hover:bg-[#F5F8FC]"
                >
                  <Download className="h-4 w-4" />
                  Export Prioritized List (CSV)
                </button>
              </div>
            </div>

            {/* Location Info */}
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                <p className="text-[10px] text-[#64748B] uppercase tracking-wide">District</p>
                <p className="text-[14px] font-semibold text-[#17243A]">{selectedLocation.district}</p>
              </div>
              <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                <p className="text-[10px] text-[#64748B] uppercase tracking-wide">Type</p>
                <p className="text-[14px] font-semibold text-[#17243A] capitalize">{selectedLocation.type.replace('_', ' ')}</p>
              </div>
              <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                <p className="text-[10px] text-[#64748B] uppercase tracking-wide">Event</p>
                <p className="text-[14px] font-semibold text-[#17243A]">{selectedLocation.disasterEvent || 'Reference Landmark'}</p>
              </div>
              <div className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-3">
                <p className="text-[10px] text-[#64748B] uppercase tracking-wide">Severity</p>
                <StatusBadge status={selectedLocation.severity || 'N/A'} />
              </div>
            </div>

            {/* Priority Score Card */}
            <div className="mb-4 rounded-xl border border-[#FFE47A] bg-[#FAF5EB] p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex flex-col items-center rounded-xl bg-[#FFE47A] p-4 min-w-[80px]">
                    <p className="text-[10px] text-[#514F4B] uppercase tracking-wide">Priority</p>
                    <p className="text-[28px] font-bold text-[#111111]">{priorityScore}</p>
                    <p className="text-[10px] text-[#514F4B]">/ 100</p>
                  </div>
                  <div className="grid grid-cols-4 gap-4 text-left">
                    <div>
                      <p className="text-[10px] text-[#64748B]">Human Exposure</p>
                      <p className="text-[16px] font-bold text-[#17243A]">{humanExposure.toFixed(0)}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Infrastructure</p>
                      <p className="text-[16px] font-bold text-[#17243A]">{infrastructureExposure.toFixed(0)}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Hazard Severity</p>
                      <p className="text-[16px] font-bold text-[#17243A]">{hazardSeverity.toFixed(0)}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Access Difficulty</p>
                      <p className="text-[16px] font-bold text-[#17243A]">{accessDifficulty.toFixed(0)}%</p>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p className="text-[12px] font-semibold text-[#17243A]">Overall Confidence</p>
                  <p className="text-[24px] font-bold text-[#1769E0]">{confidenceScore}%</p>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={confidenceFilter}
                    onChange={(e) => setConfidenceFilter(Number(e.target.value))}
                    className="w-48 accent-[#1769E0]"
                    aria-label="Confidence filter for export"
                  />
                  <p className="text-[10px] text-[#64748B]">Export filter: {confidenceFilter}%</p>
                </div>
              </div>
            </div>

            {/* Modality Evidence Grid */}
            <div className="mb-4">
              <h4 className="text-[12px] font-semibold text-[#17243A] mb-3">Multimodal Evidence ({modalities.length} sources)</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {modalities.map(mod => (
                  <div
                    key={mod.id}
                    className={`rounded-lg border p-3 transition ${mod.verified ? 'border-[#BCE8D4] bg-[#F0FDF4]' : 'border-[#FCD34D] bg-[#FEFCE8]'}`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className={`h-2.5 w-2.5 rounded-full ${MODALITY_COLORS[mod.modality as ModalityType] || 'bg-[#64748B]'}`} />
                      <span className="text-[11px] font-semibold text-[#17243A] capitalize">{mod.modality.replace('_', ' ')}</span>
                      {mod.verified && <span className="text-[9px] font-medium text-[#159B68] bg-[#BCE8D4] px-1.5 py-0.5 rounded">Verified</span>}
                    </div>
                    <p className="text-[12px] font-medium text-[#17243A] mb-1">{mod.title}</p>
                    <p className="text-[11px] text-[#64748B] mb-2">{mod.description}</p>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#64748B]">{mod.source}</span>
                      <span className={`text-[12px] font-bold ${mod.confidence >= 80 ? 'text-[#159B68]' : mod.confidence >= 60 ? 'text-[#F59E0B]' : 'text-[#EF4444]'}`}>{mod.confidence}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Disagreements */}
            {disagreements.length > 0 && (
              <div className="mb-4 rounded-lg border border-[#FCD34D] bg-[#FEFCE8] p-3">
                <h4 className="text-[12px] font-semibold text-[#92400E] mb-2 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  Modality Disagreements ({disagreements.length})
                </h4>
                {disagreements.map((disc, i) => (
                  <div key={i} className="text-[11px] text-[#92400E] mb-1">
                    <strong>{disc.modalities.join(' vs ')}:</strong> {disc.description}
                    <span className="ml-2 text-[9px] font-medium bg-[#FCD34D] px-1.5 py-0.5 rounded">{disc.severity}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Satellite Comparison Studio */}
            <div className="border-t border-[#DFE7F0] pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4 text-[#1769E0]" />
                  <h4 className="text-[14px] font-semibold text-[#17243A]">
                    Comparison Studio (Date-to-Date Satellite Engine)
                  </h4>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by satellite mission"
                    value={missionFilter}
                    onChange={(e) => setMissionFilter(e.target.value as 'ALL' | 'Sentinel-1' | 'Sentinel-2')}
                    className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[12px] text-[#17243A]"
                  >
                    <option value="ALL">All Missions</option>
                    <option value="Sentinel-1">Sentinel-1 (SAR)</option>
                    <option value="Sentinel-2">Sentinel-2 (Optical)</option>
                  </select>
                  <select
                    aria-label="Comparison mode"
                    value={comparisonMode}
                    onChange={(e) => setComparisonMode(e.target.value as ComparisonMode)}
                    className="rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] px-2.5 py-1 text-[12px] font-medium text-[#17243A]"
                  >
                    {COMPARISON_MODES.map((m) => (
                      <option key={m.id} value={m.id} disabled={m.id === 'year_to_year' && availableYears.length < 2}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <div className="inline-flex rounded-lg border border-[#DFE7F0] bg-[#F5F8FC] p-0.5 text-[11px]">
                    {([
                      { id: 'side_by_side', label: 'Side-by-Side', icon: <Columns2 className="h-3 w-3" /> },
                      { id: 'swipe', label: 'Swipe Slider', icon: <SlidersHorizontal className="h-3 w-3" /> },
                      { id: 'flood_extent', label: 'Flood Extent', icon: <Eye className="h-3 w-3" /> },
                    ] as const).map((vm) => {
                      const active = visualMode === vm.id;
                      return (
                        <button
                          key={vm.id}
                          type="button"
                          onClick={() => setVisualMode(vm.id)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors ${
                            active ? 'bg-[#1769E0] text-white' : 'text-[#64748B] hover:text-[#17243A]'
                          }`}
                        >
                          {vm.icon}
                          <span>{vm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Observation Selectors using shared-ui component */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <ObservationSelector
                  title="Observation A (Baseline / Pre-Event)"
                  badgeColor="bg-[#1769E0]"
                  filter={obsA}
                  onFilterChange={setObsA}
                  products={products}
                  availableYears={availableYears}
                />
                <ObservationSelector
                  title="Observation B (Comparison / Post-Event)"
                  badgeColor="bg-[#159B68]"
                  filter={obsB}
                  onFilterChange={setObsB}
                  products={products}
                  availableYears={availableYears}
                />
              </div>

              {(activeSceneA?.mission === 'Sentinel-2' && (activeSceneA.cloud_cover_pct ?? 0) > 30) ||
               (activeSceneB?.mission === 'Sentinel-2' && (activeSceneB.cloud_cover_pct ?? 0) > 30) && (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#FCD34D] bg-[#FEF6E8] px-3 py-2 text-[12px] text-[#92400E]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E9A23B]" />
                  <span>
                    <strong>Evidence Quality Advisory:</strong> Selected optical Sentinel-2 scene exceeds 30% cloud cover.
                    Cross-check with Sentinel-1 SAR or verified field reports before confirming inundation.
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Map Display */}
          <div className="overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE7F0] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1769E0]" />
                <span className="font-semibold text-[#17243A]">
                  {visualMode === 'side_by_side' ? 'Synchronized Side-by-Side Comparison' :
                   visualMode === 'swipe' ? 'Interactive Swipe Comparison' : 'Satellite Footprints & Candidate Flood Extent'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#17243A]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS1Footprints} onChange={(e) => setShowS1Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-1
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS2Footprints} onChange={(e) => setShowS2Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-2
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showFloodPolygons} onChange={(e) => setShowFloodPolygons(e.target.checked)} className="accent-[#1769E0]" />
                  Candidate Inundation
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showHazardZones} onChange={(e) => setShowHazardZones(e.target.checked)} className="accent-[#F59E0B]" />
                  Hazard Zones (Bhuvan)
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showExposureLayer} onChange={(e) => setShowExposureLayer(e.target.checked)} className="accent-[#EF4444]" />
                  Exposure Layer
                </label>
              </div>
            </div>

            {visualMode === 'side_by_side' ? (
              <div className="grid h-[400px] grid-cols-1 divide-y divide-[#DFE7F0] md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="relative h-full">
                  <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BFDBFE] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
                    Obs A: {activeSceneA ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10) : 'No scene'}
                  </div>
                  <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')} boundaryData={boundaryDataA} selectedDistrictName={selectedLocation.district} flyToOnMarkerClick={false} />
                </div>
                <div className="relative h-full">
                  <div className="pointer-events-none absolute top-2 left-2 z-10 rounded-md border border-[#BCE8D4] bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
                    Obs B: {activeSceneB ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10) : 'No scene'}
                  </div>
                  <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')} boundaryData={boundaryDataB} selectedDistrictName={selectedLocation.district} flyToOnMarkerClick={false} />
                </div>
              </div>
            ) : visualMode === 'swipe' ? (
              <div className="relative h-[400px] w-full overflow-hidden">
                <div className="absolute inset-0">
                  <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')} boundaryData={boundaryDataB} selectedDistrictName={selectedLocation.district} flyToOnMarkerClick={false} />
                </div>
                <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - swipePercent}% 0 0)` }}>
                  <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')} boundaryData={boundaryDataA} selectedDistrictName={selectedLocation.district} flyToOnMarkerClick={false} />
                </div>
                <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-[#1769E0]" style={{ left: `${swipePercent}%` }} />
                <div className="pointer-events-none absolute top-2 left-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#1769E0] shadow-sm">
                  Obs A: {activeSceneA ? new Date(activeSceneA.acquisition_time).toISOString().slice(0, 10) : 'None'}
                </div>
                <div className="pointer-events-none absolute top-2 right-2 z-20 rounded-md bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-[#159B68] shadow-sm">
                  Obs B: {activeSceneB ? new Date(activeSceneB.acquisition_time).toISOString().slice(0, 10) : 'None'}
                </div>
                <div className="absolute inset-x-0 bottom-3 z-30 flex justify-center px-6">
                  <div className="flex w-full max-w-md items-center gap-3 rounded-full border border-[#DFE7F0] bg-white/95 px-4 py-1.5 shadow-md">
                    <span className="text-[11px] font-semibold text-[#1769E0]">A</span>
                    <input type="range" min={0} max={100} value={swipePercent} onChange={(e) => setSwipePercent(Number(e.target.value))} aria-label="Comparison swipe slider" className="w-full accent-[#1769E0]" />
                    <span className="text-[11px] font-semibold text-[#159B68]">B</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[400px]">
                <TrinetraMap layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')} boundaryData={boundaryData} selectedDistrictName={selectedLocation.district} flyToOnMarkerClick={false} />
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-[#DFE7F0] bg-white shadow-[0_1px_2px_rgba(23,36,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE7F0] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#1769E0]" />
                <span className="font-semibold text-[#17243A]">
                  Satellite Footprints & Candidate Flood Extent (Visakhapatnam Focus)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#17243A]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS1Footprints} onChange={(e) => setShowS1Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-1
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showS2Footprints} onChange={(e) => setShowS2Footprints(e.target.checked)} className="accent-[#1769E0]" />
                  Sentinel-2
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showFloodPolygons} onChange={(e) => setShowFloodPolygons(e.target.checked)} className="accent-[#1769E0]" />
                  Candidate Inundation
                </label>
              </div>
            </div>

            {visualMode === 'side_by_side' ? (
              <div className="grid h-[420px] grid-cols-1 divide-y divide-[#DFE7F0] md:grid-cols-2 md:divide-x md:divide-y-0">
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryDataA}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryDataB}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
              </div>
            ) : visualMode === 'swipe' ? (
              <div className="relative h-[420px] w-full overflow-hidden">
                <div className="absolute inset-0">
                  <TrinetraMap
                    layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                    boundaryData={boundaryDataB}
                    selectedDistrictName="Visakhapatnam"
                    flyToOnMarkerClick={false}
                  />
                </div>
                <div
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - swipePercent}% 0 0)` }}
                >
                  <TrinetraMap
                    layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                    boundaryData={boundaryDataA}
                    selectedDistrictName="Visakhapatnam"
                    flyToOnMarkerClick={false}
                  />
                </div>
                <div className="absolute inset-x-0 bottom-3 z-30 flex justify-center px-6">
                  <div className="flex w-full max-w-md items-center gap-3 rounded-full border border-[#DFE7F0] bg-white/95 px-4 py-1.5 shadow-md">
                    <span className="text-[11px] font-semibold text-[#1769E0]">A</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={swipePercent}
                      onChange={(e) => setSwipePercent(Number(e.target.value))}
                      aria-label="Comparison swipe slider"
                      className="w-full accent-[#1769E0]"
                    />
                    <span className="text-[11px] font-semibold text-[#159B68]">B</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[420px]">
                <TrinetraMap
                  layers={INITIAL_AND_PLANNED_LAYERS.filter((l: GisLayerDefinition) => l.category === 'initial')}
                  boundaryData={boundaryData}
                  selectedDistrictName="Visakhapatnam"
                  flyToOnMarkerClick={false}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default DisasterIntelligence3DView;