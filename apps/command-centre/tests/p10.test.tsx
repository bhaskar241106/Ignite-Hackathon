import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SatelliteIntelligenceView } from '../src/components/SatelliteIntelligenceView';

vi.mock('../src/components/TrinetraMap', () => ({
  TrinetraMap: ({
    boundaryData,
  }: {
    boundaryData: Record<string, { features: unknown[] }>;
  }) => (
    <div data-testid="mock-map">
      {Object.entries(boundaryData)
        .map(([id, collection]) => `${id}:${collection.features.length}`)
        .join('|')}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
});

describe('P10 SatelliteIntelligenceView', () => {
  it('displays satellite observation metadata and honest empty processing state', async () => {
    const footprint = {
      type: 'Polygon' as const,
      coordinates: [[[79, 15], [80, 15], [80, 16], [79, 16], [79, 15]]],
    };
    const mockApi = {
      listSatelliteProducts: vi.fn().mockResolvedValue({
        ok: true,
        data: [
          {
            id: 'sat-1',
            mission: 'Sentinel-1',
            product_identifier: 'S1A_IW_GRDH_1SDV_20261015',
            product_type: 'GRD',
            acquisition_time: '2026-10-15T00:30:00Z',
            publication_time: null,
            download_time: null,
            processing_time: null,
            orbit_direction: 'DESCENDING',
            relative_orbit: 48,
            polarization: 'VV+VH',
            cloud_cover_pct: null,
            spatial_resolution_m: 10,
            crs: 'EPSG:4326',
            footprint,
            source_name: 'Copernicus Data Space Ecosystem',
            source_url: null,
            status: 'discovered',
            quality_notes: null,
          },
        ],
      }),
      listSatelliteProcessingRuns: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      listFloodExtentResults: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      listWaterChangeResults: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    } as unknown as Parameters<typeof SatelliteIntelligenceView>[0]['apiClient'];

    render(
      <SatelliteIntelligenceView
        apiClient={mockApi}
        districtBoundaryFc={{
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              id: 'district-1',
              geometry: { type: 'Polygon', coordinates: [] },
              properties: { name: 'Test district' },
            },
          ],
        }}
      />,
    );

    expect(await screen.findByText('S1A_IW_GRDH_1SDV_20261015')).toBeTruthy();
    expect(screen.getAllByText('discovered').length).toBeGreaterThan(0);
    expect(screen.getByText(/No satellite flood-processing runs/i)).toBeTruthy();
    expect(screen.getAllByTestId('mock-map').some((map) => map.textContent?.includes('satellite-s1-footprints:1'))).toBe(true);
    expect(screen.getAllByTestId('mock-map').some((map) => map.textContent?.includes('ap-district-boundaries:1'))).toBe(true);
    expect(screen.getAllByText('Sentinel-1').length).toBeGreaterThan(0);
  });

  it('loads prior-year records beyond the first page and selects real years for comparison', async () => {
    const currentPage = Array.from({ length: 100 }, (_, index) => ({
      id: `current-${index}`,
      mission: 'Sentinel-1' as const,
      product_identifier: `current-scene-${index}`,
      product_type: 'GRD',
      acquisition_time: `2025-10-${String((index % 28) + 1).padStart(2, '0')}T00:30:00Z`,
      publication_time: null,
      download_time: null,
      processing_time: null,
      orbit_direction: 'DESCENDING',
      relative_orbit: 48,
      polarization: 'VV+VH',
      cloud_cover_pct: null,
      spatial_resolution_m: 10,
      crs: 'EPSG:4326',
      footprint: null,
      source_name: 'Copernicus Data Space Ecosystem',
      source_url: null,
      status: 'discovered',
      quality_notes: null,
    }));
    const priorYearProduct = {
      ...currentPage[0]!,
      id: 'prior-year',
      product_identifier: 'prior-year-scene',
      acquisition_time: '2024-10-15T00:30:00Z',
    };
    const listSatelliteProducts = vi.fn(({ offset = 0 }: { offset?: number }) =>
      Promise.resolve({
        ok: true,
        data: offset === 0 ? currentPage : [priorYearProduct],
      }),
    );
    const mockApi = {
      listSatelliteProducts,
      listSatelliteProcessingRuns: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      listFloodExtentResults: vi.fn().mockResolvedValue({ ok: true, data: [] }),
      listWaterChangeResults: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    } as unknown as Parameters<typeof SatelliteIntelligenceView>[0]['apiClient'];

    render(<SatelliteIntelligenceView apiClient={mockApi} />);

    expect(await screen.findByText('prior-year-scene')).toBeTruthy();
    expect(listSatelliteProducts).toHaveBeenNthCalledWith(1, { limit: 100, offset: 0 });
    expect(listSatelliteProducts).toHaveBeenNthCalledWith(2, { limit: 100, offset: 100 });
    expect((screen.getByLabelText('Comparison mode') as HTMLSelectElement).value).toBe('year_to_year');
    expect(
      (screen.getByLabelText('Observation A (Baseline / Pre-Event) year') as HTMLSelectElement).value,
    ).toBe('2024');
    expect(
      (screen.getByLabelText('Observation B (Comparison / Post-Event) year') as HTMLSelectElement).value,
    ).toBe('2025');
  });
});
