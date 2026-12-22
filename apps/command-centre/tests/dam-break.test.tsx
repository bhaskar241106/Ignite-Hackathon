import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DamBreakIntelligence } from '../src/components/intelligence/DamBreakIntelligence';

vi.mock('../src/components/intelligence/IntelligenceLeafletMap', () => ({
  IntelligenceLeafletMap: () => <div data-testid="protected-leaflet-map">Protected Leaflet Map</div>,
}));

vi.mock('../src/services/intelligence/OpenMeteoService', () => ({
  fetchRiverDischarge: vi.fn().mockResolvedValue({
    latitude: 17.2797,
    longitude: 81.6512,
    dates: ['2026-12-22'],
    discharge: [0.3],
    dischargeMean: [0.3],
    dischargeMax: [0.3],
    currentDischarge: 0.3,
    peak7dDischarge: 0.3,
    fetchedAt: Date.now(),
  }),
  fetchPointWeather: vi.fn().mockResolvedValue({
    latitude: 17.2797,
    longitude: 81.6512,
    elevation: 27,
    temperatureC: 28,
    relativeHumidity: 60,
    apparentTemperatureC: 30,
    precipitationMm: 0,
    windSpeedKmh: 2.6,
    soilMoistureTop: 0.255,
    soilMoistureRoot: 0.24,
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

vi.mock('../src/services/intelligence/TerrariumElevationService', () => ({
  sampleTerrainAndSlope: vi.fn().mockResolvedValue({
    elevationMeters: 27,
    slopeDegrees: 2.5,
    source: 'aws-terrarium',
  }),
}));

afterEach(() => {
  cleanup();
});

describe('DamBreakIntelligence', () => {
  it('renders reservoir controls, distinct GLOFAS vs Simulated Discharge cards, protected map, and settlement sorting', async () => {
    const onInspectIn3D = vi.fn();
    render(<DamBreakIntelligence onInspectIn3D={onInspectIn3D} />);

    expect(screen.getByTestId('protected-leaflet-map')).toBeTruthy();
    expect(screen.getByText('Live GLOFAS Flow')).toBeTruthy();
    expect(screen.getByText('Simulated Discharge')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('0.3 m³/s')).toBeTruthy();
      expect(screen.getByText(/Soil saturation: 25\.5%/i)).toBeTruthy();
    });

    // Change reservoir
    fireEvent.change(screen.getByLabelText('Target Reservoir / Barrage'), {
      target: { value: 'prakasam' },
    });
    expect(screen.getByText(/Krishnalanka & Tadepalli Lowlands/i)).toBeTruthy();

    // Sort by distance
    fireEvent.change(screen.getByLabelText('Sort affected settlements'), {
      target: { value: 'distance' },
    });
    expect(screen.getByDisplayValue('Distance (Nearest)')).toBeTruthy();

    // 3D Inspection trigger
    fireEvent.click(screen.getByText('Inspect Dam in 3D'));
    expect(onInspectIn3D).toHaveBeenCalledTimes(1);
  });
});
