import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ExternalDatasetCataloguePanel } from '../src/components/ExternalDatasetCataloguePanel';

afterEach(() => {
  cleanup();
});

describe('P09 ExternalDatasetCataloguePanel', () => {
  it('renders dataset provenance, import status, and spatial exposure summary', async () => {
    const mockApi = {
      listExternalDatasets: vi.fn().mockResolvedValue({
        ok: true,
        data: [
          {
            id: 'ds-1',
            source_name: 'WorldPop',
            dataset_title: 'WorldPop India 100m Population Count Grid',
            provider: 'WorldPop',
            source_url: 'https://www.worldpop.org/',
            dataset_category: 'population',
            dataset_version: '2020-constrained',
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
          mapped_building_footprints: 0,
          nearby_road_segments: 0,
          nearby_road_length_m: 0,
          nearby_healthcare_facilities: 0,
          nearby_emergency_facilities: 0,
          nearby_water_features: 0,
        },
      }),
    } as unknown as Parameters<typeof ExternalDatasetCataloguePanel>[0]['apiClient'];

    render(<ExternalDatasetCataloguePanel apiClient={mockApi} />);

    expect(await screen.findByText('WorldPop India 100m Population Count Grid')).toBeTruthy();
    expect(screen.getByText('investigated')).toBeTruthy();
    expect(screen.getByText(/CC-BY-4.0/i)).toBeTruthy();
    expect(screen.getByText(/Spatial Exposure Baseline/i)).toBeTruthy();
  });
});
