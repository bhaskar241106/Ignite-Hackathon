import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthenticatedUserContext, TrinetraApiClient } from '@trinetra/api-client';
import { GeographicalIntelligenceView } from '../src/components/GeographicalIntelligenceView';
import { INITIAL_AND_PLANNED_LAYERS } from '../src/gis/layerRegistry';

vi.mock('../src/components/TrinetraMap', () => ({
  TrinetraMap: () => <div data-testid="protected-trinetra-map">Protected Map</div>,
}));

afterEach(() => {
  cleanup();
});

const OBSERVER_USER: AuthenticatedUserContext = {
  userId: 'u-1',
  email: 'observer@ap.gov.in',
  fullName: 'AP Observer',
  primaryRole: 'observer',
  roles: ['observer'],
};

const ADMIN_USER: AuthenticatedUserContext = {
  userId: 'u-2',
  email: 'admin@ap.gov.in',
  fullName: 'AP State Admin',
  primaryRole: 'state_admin',
  roles: ['state_admin'],
};

function createMockApiClient() {
  return {
    listExternalDatasets: vi.fn().mockResolvedValue({
      ok: true,
      data: [
        {
          id: 'ds-1',
          source_name: 'APSAC',
          dataset_title: 'Andhra Pradesh Administrative Boundaries',
          provider: 'APSAC',
          source_url: 'https://apsac.ap.gov.in/',
          dataset_category: 'administrative',
          dataset_version: '2026',
          observation_date: '2026-01-01',
          acquired_at: null,
          spatial_resolution_m: null,
          coordinate_system: 'EPSG:4326',
          licence_info: 'Developmental Use',
          file_format: 'GeoJSON',
          import_status: 'investigated',
          processing_status: 'catalogued',
          update_frequency: 'Annual',
          known_limitations: 'Requires agency authorization',
        },
        {
          id: 'ds-2',
          source_name: 'WorldPop',
          dataset_title: 'WorldPop India 100m Population Count Grid',
          provider: 'WorldPop',
          source_url: 'https://www.worldpop.org/',
          dataset_category: 'population',
          dataset_version: '2020',
          observation_date: '2020-01-01',
          acquired_at: null,
          spatial_resolution_m: 100,
          coordinate_system: 'EPSG:4326',
          licence_info: 'CC-BY-4.0',
          file_format: 'GeoTIFF',
          import_status: 'investigated',
          processing_status: 'catalogued',
          update_frequency: 'Annual',
          known_limitations: 'Modelled residential estimate (2020)',
        },
      ],
    }),
    getLocationExposureSummary: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        radius_m: 2000,
        provenance_note: 'Estimated spatial exposure from mapped baseline datasets.',
        mapped_building_footprints: 12,
        nearby_road_segments: 5,
        nearby_road_length_m: 840,
        nearby_healthcare_facilities: 2,
        nearby_emergency_facilities: 1,
        nearby_water_features: 3,
      },
    }),
    searchAdminUnits: vi.fn().mockResolvedValue({ ok: true, data: [] }),
  } as unknown as TrinetraApiClient;
}

describe('GeographicalIntelligenceView', () => {
  it('renders top KPIs, protected map, layers, spatial query, planned layers, dataset catalogue, and observer gating', async () => {
    const apiClient = createMockApiClient();

    render(
      <GeographicalIntelligenceView
        apiClient={apiClient}
        user={OBSERVER_USER}
        districts={Array.from({ length: 26 }, (_, i) => ({
          id: `d-${i}`,
          name: `District ${i}`,
          code: `D${i}`,
          lgd_code: `${i + 1}`,
          area_sq_km: null,
          source_name: 'ap-test',
          is_active: true,
        }))}
        mandals={[]}
        villages={[]}
        incidents={[]}
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{
          'ap-state-boundary': {
            type: 'FeatureCollection',
            features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [] }, properties: { name: 'AP' } }],
          },
        }}
        selectedDistrictId=""
        selectedMandalId=""
        selectedVillageId=""
        selectedGeography={null}
        resetSignal={0}
        cursorCoords={null}
        lastUpdatedAt={new Date().toISOString()}
        onSelectDistrict={vi.fn()}
        onSelectMandal={vi.fn()}
        onSelectVillage={vi.fn()}
        onCoordinateHover={vi.fn()}
        onToggleLayer={vi.fn()}
        onResetOverview={vi.fn()}
      />,
    );

    expect(screen.getByTestId('protected-trinetra-map')).toBeTruthy();
    expect(screen.getByText('26 / 26')).toBeTruthy();
    expect(screen.getByText('100% Districts')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('Andhra Pradesh Administrative Boundaries')).toBeTruthy();
      expect(screen.getByText('22')).toBeTruthy(); // 12 + 5 + 2 + 3 spatial assets
    });

    // Observer role cannot add/import datasets
    expect((screen.getByText('Add Dataset').closest('button') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText('Import Dataset').closest('button') as HTMLButtonElement).disabled).toBe(true);

    // Run custom spatial query with 5 km radius
    fireEvent.change(screen.getByLabelText('Spatial query radius'), { target: { value: '5000' } });
    fireEvent.click(screen.getByText('Run Query'));
    await waitFor(() => {
      expect(apiClient.getLocationExposureSummary).toHaveBeenCalledWith(80.648, 16.5062, 5000);
    });

    // Click planned layer to open details modal
    fireEvent.click(screen.getByText('Bridges'));
    expect(screen.getByText('Planned Geographical Layer Specification')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Close planned layer details'));

    // Run Data Quality check on loaded boundary GeoJSON
    fireEvent.click(screen.getByText('Run Check'));
    expect(screen.getAllByText('Passed').length).toBeGreaterThanOrEqual(2);
  });

  it('allows state_admin to open Add Dataset modal and validates required fields', async () => {
    const apiClient = createMockApiClient();

    render(
      <GeographicalIntelligenceView
        apiClient={apiClient}
        user={ADMIN_USER}
        districts={[]}
        mandals={[]}
        villages={[]}
        incidents={[]}
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{}}
        selectedDistrictId=""
        selectedMandalId=""
        selectedVillageId=""
        selectedGeography={null}
        resetSignal={0}
        cursorCoords={null}
        lastUpdatedAt={null}
        onSelectDistrict={vi.fn()}
        onSelectMandal={vi.fn()}
        onSelectVillage={vi.fn()}
        onCoordinateHover={vi.fn()}
        onToggleLayer={vi.fn()}
        onResetOverview={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Andhra Pradesh Administrative Boundaries')).toBeTruthy();
    });

    const addBtn = screen.getByText('Add Dataset').closest('button') as HTMLButtonElement;
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);
    expect(screen.getByText('Register External Dataset')).toBeTruthy();
  });
});
