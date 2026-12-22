import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SatelliteIntelligenceView } from '../src/components/SatelliteIntelligenceView';

vi.mock('../src/components/TrinetraMap', () => ({
  TrinetraMap: () => <div data-testid="mock-map" />,
}));

afterEach(() => {
  cleanup();
});

describe('P10 SatelliteIntelligenceView', () => {
  it('displays satellite observation metadata and honest empty processing state', async () => {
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
            footprint: null,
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

    render(<SatelliteIntelligenceView apiClient={mockApi} />);

    expect(await screen.findByText('S1A_IW_GRDH_1SDV_20261015')).toBeTruthy();
    expect(screen.getByText('discovered')).toBeTruthy();
    expect(screen.getByText(/No satellite flood-processing runs/i)).toBeTruthy();
  });
});
