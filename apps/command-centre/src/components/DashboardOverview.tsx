import type {
  AdminUnitRecord,
  DisasterEventRecord,
  GeoJsonFeatureCollection,
  IncidentSummaryRecord,
  OverviewSituationCounts,
} from '@trinetra/api-client';
import type { GisLayerDefinition } from '../gis/layerRegistry';
import { SituationSummary } from './SituationSummary';
import { StatewideMap } from './StatewideMap';
import { RecentIncidentActivity } from './RecentIncidentActivity';
import { DisasterEventSummary } from './DisasterEventSummary';
import { AlertPanel } from './AlertPanel';
import { GeographyInspector, type SelectedGeography } from './GeographyInspector';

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
}: DashboardOverviewProps) {
  return (
    <div className="space-y-4">
      <SituationSummary
        counts={counts}
        districtsCount={districts.length}
        loading={loading}
        error={error}
        onRetry={onRetry}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <StatewideMap
            layers={layers}
            boundaryData={boundaryData}
            incidents={incidents}
            resetSignal={resetSignal}
            cursorCoords={cursorCoords}
            onCoordinateHover={onCoordinateHover}
            onToggleLayer={onToggleLayer}
            onResetOverview={onResetOverview}
          />
          <RecentIncidentActivity
            incidents={incidents}
            loading={loading}
            error={error}
            onRetry={onRetry}
          />
        </div>

        <div className="space-y-4">
          <div className="rounded border border-slate-800 bg-slate-900 p-3">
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
          <DisasterEventSummary
            events={events}
            loading={loading}
            error={error}
            onRetry={onRetry}
          />
        </div>
      </div>
    </div>
  );
}
