import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { TrinetraApiClient } from '@trinetra/api-client';
import { LiveSituationMapView } from '../src/components/LiveSituationMapView';
import { INITIAL_AND_PLANNED_LAYERS } from '../src/gis/layerRegistry';

vi.mock('../src/components/TrinetraMap', () => ({
  TrinetraMap: () => <div data-testid="protected-trinetra-map">Protected Map</div>,
}));

vi.mock('../src/services/intelligence/OpenMeteoService', () => ({
  fetchPointWeather: vi.fn().mockResolvedValue({
    latitude: 16.5062,
    longitude: 80.648,
    elevation: 25,
    temperatureC: 28,
    relativeHumidity: 62,
    apparentTemperatureC: 30,
    precipitationMm: 0,
    windSpeedKmh: 12,
    soilMoistureTop: null,
    soilMoistureRoot: null,
    hourlyTime: [],
    hourlyTemperatureC: [],
    hourlyRelativeHumidity: [],
    hourlyPrecipitationMm: [],
    hourlyApparentTempC: [],
    hourlySoilMoistureTop: [],
    next24hRainMm: 0,
    next72hRainMm: 0,
    peak3hRainMm: 0,
    fetchedAt: Date.now(),
  }),
}));

afterEach(() => {
  cleanup();
});

function createMockApiClient(overrides?: Partial<TrinetraApiClient>): TrinetraApiClient {
  return {
    getAnalyticsReport: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        generatedAt: new Date().toISOString(),
        dateFrom: null,
        dateTo: null,
        totalIncidents: 0,
        totalEvents: 0,
        totalEvidence: 0,
        byCategory: [],
        byDistrict: [],
        byStatus: [],
        bySeverity: [],
        byVerification: [],
        incidentTrend: [],
        evidenceTrend: [],
      },
    }),
    ...overrides,
  } as unknown as TrinetraApiClient;
}

describe('LiveSituationMapView', () => {
  it('renders top KPI cards, protected map, empty recent activity, and quick actions', async () => {
    const onNavigateRoute = vi.fn();
    const onRefresh = vi.fn();

    render(
      <LiveSituationMapView
        apiClient={createMockApiClient()}
        counts={{
          activeDisasterEvents: 0,
          reportedIncidents: 0,
          awaitingVerification: 0,
          criticalIncidents: 0,
          evidenceRecords: 0,
        }}
        incidents={[]}
        events={[]}
        districts={Array.from({ length: 26 }, (_, i) => ({
          id: `d-${i}`,
          name: `District ${i}`,
          code: `D${i}`,
          lgd_code: `${i + 1}`,
          area_sq_km: null,
          source_name: 'ap-test',
          is_active: true,
        }))}
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{}}
        loading={false}
        error={null}
        lastUpdatedAt={new Date().toISOString()}
        resetSignal={0}
        cursorCoords={null}
        onCoordinateHover={vi.fn()}
        onToggleLayer={vi.fn()}
        onResetOverview={vi.fn()}
        onRefresh={onRefresh}
        onSelectIncident={vi.fn()}
        onNavigateRoute={onNavigateRoute}
      />,
    );

    expect(screen.getByText('Active Incidents')).toBeTruthy();
    expect(screen.getByText('Critical Alerts')).toBeTruthy();
    expect(screen.getByText('26 / 26')).toBeTruthy();
    expect(screen.getByText('100% Coverage')).toBeTruthy();
    expect(screen.getByText('Response Teams')).toBeTruthy();
    expect(screen.getByText('Dispatch feed not connected')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('28°C')).toBeTruthy();
    });

    expect(screen.getByTestId('protected-trinetra-map')).toBeTruthy();
    expect(screen.getByText('No recent incidents')).toBeTruthy();

    fireEvent.click(screen.getByText('Report Incident'));
    expect(screen.getByText(/Incident creation UI form is not yet implemented/i)).toBeTruthy();

    fireEvent.click(screen.getByText('District Snapshot'));
    expect(onNavigateRoute).toHaveBeenCalledWith('geographical-intelligence');

    fireEvent.click(screen.getByText('Generate Report'));
    expect(onNavigateRoute).toHaveBeenCalledWith('analytics');
  });

  it('renders populated recent activity and triggers incident navigation on click', async () => {
    const onSelectIncident = vi.fn();
    const nowIso = new Date().toISOString();

    render(
      <LiveSituationMapView
        apiClient={createMockApiClient({
          getAnalyticsReport: vi.fn().mockResolvedValue({
            ok: true,
            data: {
              generatedAt: nowIso,
              dateFrom: null,
              dateTo: null,
              totalIncidents: 2,
              totalEvents: 1,
              totalEvidence: 3,
              byCategory: [],
              byDistrict: [],
              byStatus: [
                { label: 'dispatched', count: 1 },
                { label: 'resolved', count: 1 },
              ],
              bySeverity: [
                { label: 'critical', count: 1 },
                { label: 'medium', count: 1 },
              ],
              byVerification: [],
              incidentTrend: [],
              evidenceTrend: [],
            },
          }),
        })}
        counts={{
          activeDisasterEvents: 1,
          reportedIncidents: 2,
          awaitingVerification: 1,
          criticalIncidents: 1,
          evidenceRecords: 3,
        }}
        incidents={[
          {
            id: 'inc-101',
            title: 'Godavari Embankment Breach',
            severity: 'critical',
            current_status: 'dispatched',
            verification_status: 'officer_reported',
            reported_at: nowIso,
            location: null,
            incident_categories: { display_name: 'Flood' },
            districts: { name: 'East Godavari' },
          },
        ]}
        events={[]}
        districts={[]}
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{}}
        loading={false}
        error={null}
        lastUpdatedAt={nowIso}
        resetSignal={0}
        cursorCoords={null}
        onCoordinateHover={vi.fn()}
        onToggleLayer={vi.fn()}
        onResetOverview={vi.fn()}
        onRefresh={vi.fn()}
        onSelectIncident={onSelectIncident}
        onNavigateRoute={vi.fn()}
      />,
    );

    const item = await screen.findByText('Godavari Embankment Breach');
    fireEvent.click(item);
    expect(onSelectIncident).toHaveBeenCalledWith('inc-101');
  });
});
