import type {
  AdminUnitRecord,
  AuthenticatedUserContext,
  DisasterEventRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OperationalZoneRecord,
  OverviewSituationCounts,
  TrinetraApiClient,
} from '@trinetra/api-client';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import { SituationSummary } from './SituationSummary';
import { StatewideMap } from './StatewideMap';
import { RecentIncidentActivity } from './RecentIncidentActivity';
import { DisasterEventSummary } from './DisasterEventSummary';
import { AlertPanel } from './AlertPanel';
import { GeographyInspector, type SelectedGeography } from './GeographyInspector';
import { IncidentManagementView } from './IncidentManagementView';
import { DisasterEventsView } from './DisasterEventsView';

export interface DashboardOverviewProps {
  counts: OverviewSituationCounts | null;
  districts: AdminUnitRecord[];
  incidents: IncidentSummaryRecord[];
  events: DisasterEventRecord[];
  layers: GisLayerDefinition[];
  boundaryData: Record<string, GeoJsonFeatureCollection>;
  loading: boolean;
  error: string | null;
  resetSignal: number;
  cursorCoords: { lon: number; lat: number } | null;
  selectedDistrictId: string;
  selectedMandalId: string;
  selectedVillageId: string;
  mandals: AdminUnitRecord[];
  villages: AdminUnitRecord[];
  selectedGeography: SelectedGeography | null;
  onSelectDistrict: (id: string) => void;
  onSelectMandal: (id: string) => void;
  onSelectVillage: (id: string) => void;
  onCoordinateHover: (coords: { lon: number; lat: number } | null) => void;
  onToggleLayer: (layerId: string) => void;
  onResetOverview: () => void;
  onRetry: () => void;
  apiClient?: TrinetraApiClient | null;
  user?: AuthenticatedUserContext;
  initialIncidentId?: string | null;
  onOpenEvidence?: (evidenceId: string) => void;
  onSelectIncident?: (incidentId: string) => void;
  fusionSummary?: {
    topZoneName: string;
    topRankScore: number;
    disagreementCount: number;
    totalZones: number;
  } | null;
  onOpenFusionSpace?: () => void;
  operationalZones?: OperationalZoneRecord[] | undefined;
  onSelectOperationalZone?: ((zoneId: string) => void) | undefined;
}

export function DashboardOverview({
  counts,
  districts,
  incidents,
  events,
  layers,
  boundaryData,
  loading,
  error,
  resetSignal,
  cursorCoords,
  selectedDistrictId,
  selectedMandalId,
  selectedVillageId,
  mandals,
  villages,
  selectedGeography,
  onSelectDistrict,
  onSelectMandal,
  onSelectVillage,
  onCoordinateHover,
  onToggleLayer,
  onResetOverview,
  onRetry,
  apiClient = null,
  user,
  initialIncidentId = null,
  onOpenEvidence,
  onSelectIncident,
  fusionSummary = null,
  onOpenFusionSpace,
  operationalZones = [],
  onSelectOperationalZone,
}: DashboardOverviewProps) {
  const selectedDistrictName = districts.find((d) => d.id === selectedDistrictId)?.name ?? null;

  return (
    <div className="space-y-4">
      <SituationSummary
        counts={counts}
        districtsCount={districts.length}
        loading={loading}
        error={error}
        onRetry={onRetry}
      />

      {fusionSummary && onOpenFusionSpace && (
        <section
          aria-label="Multimodal Fusion Prioritisation Summary"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/15 bg-[#FAF5EB] px-4 py-2.5 text-xs shadow-[0_2px_6px_rgba(17,17,17,0.04)]"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded bg-[#111111] px-2 py-0.5 font-mono text-[10px] font-bold text-[#FFD02F]">
              FUSION 50/30/20
            </span>
            <span className="font-semibold text-[#111111]">
              Top Visakhapatnam Mandal: {fusionSummary.topZoneName} (rankScore {fusionSummary.topRankScore.toFixed(3)})
            </span>
            <span className="font-mono text-[11px] text-[#514F4B]">
              • {fusionSummary.totalZones} LGD mandals • {fusionSummary.disagreementCount} VERIFY FIRST flag(s) • Uncalibrated heuristic
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenFusionSpace}
            className="rounded-md border border-[#111111] bg-[#FFE47A] px-3 py-1 font-mono text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFD02F]"
          >
            Open Fusion Space →
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <StatewideMap
            layers={layers}
            boundaryData={boundaryData}
            incidents={incidents}
            resetSignal={resetSignal}
            cursorCoords={cursorCoords}
            selectedDistrictName={selectedDistrictName}
            operationalZones={operationalZones}
            onOperationalZoneSelect={onSelectOperationalZone}
            onCoordinateHover={onCoordinateHover}
            onToggleLayer={onToggleLayer}
            onResetOverview={onResetOverview}
            onSelectIncident={onSelectIncident}
            onSelectDistrictName={(distName) => {
              const matched = districts.find(
                (d) => d.name.trim().toLowerCase() === distName.trim().toLowerCase(),
              );
              if (matched) onSelectDistrict(matched.id);
            }}
          />
          {!apiClient && (
            <RecentIncidentActivity
              incidents={incidents}
              loading={loading}
              error={error}
              onRetry={onRetry}
            />
          )}
        </div>

        <div className="space-y-4 xl:col-span-4">
          <div className="rounded-lg border border-black/15 bg-white p-4 shadow-[0_2px_6px_rgba(17,17,17,0.04)]">
            <GeographyInspector
              districts={districts}
              mandals={mandals}
              villages={villages}
              selectedDistrictId={selectedDistrictId}
              selectedMandalId={selectedMandalId}
              selectedVillageId={selectedVillageId}
              searchQuery=""
              searchResults={[]}
              selectedGeography={selectedGeography}
              onSelectDistrict={onSelectDistrict}
              onSelectMandal={onSelectMandal}
              onSelectVillage={onSelectVillage}
              onSearchChange={() => {}}
              onResetOverview={onResetOverview}
            />
          </div>
          <AlertPanel incidents={incidents} events={events} />
          {!apiClient && (
            <DisasterEventSummary
              events={events}
              loading={loading}
              error={error}
              onRetry={onRetry}
            />
          )}
        </div>
      </div>

      {apiClient && user && (
        <div className="space-y-4">
          <IncidentManagementView
            apiClient={apiClient}
            user={user}
            districts={districts}
            initialIncidentId={initialIncidentId}
            onOpenEvidence={onOpenEvidence}
            onIncidentUpdated={onRetry}
          />
          <DisasterEventsView
            apiClient={apiClient}
            onOpenIncident={(incId) => onSelectIncident?.(incId)}
          />
        </div>
      )}
    </div>
  );
}
