import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AP_OVERVIEW_VIEWPORT, INITIAL_AND_PLANNED_LAYERS } from '../src/gis/layerRegistry';
import { LayerControlPanel } from '../src/components/LayerControlPanel';
import { GeographyInspector } from '../src/components/GeographyInspector';
import { TrinetraMap } from '../src/components/TrinetraMap';

describe('GIS Layer Registry & Overview', () => {
  it('centers on Andhra Pradesh with valid zoom bounds', () => {
    expect(AP_OVERVIEW_VIEWPORT.center).toEqual([79.74, 15.91]);
    expect(AP_OVERVIEW_VIEWPORT.zoom).toBeGreaterThan(5);
  });

  it('includes all 5 initial administrative layers and extensible planned future layers', () => {
    const initial = INITIAL_AND_PLANNED_LAYERS.filter((l) => l.category === 'initial');
    const planned = INITIAL_AND_PLANNED_LAYERS.filter((l) => l.category === 'planned_future');
    expect(initial).toHaveLength(5);
    expect(planned.length).toBeGreaterThanOrEqual(12);
    expect(planned.every((l) => l.status === 'planned' && l.visible === false)).toBe(true);
  });
});

describe('LayerControlPanel', () => {
  it('toggles visibility of initial layers and displays planned layers', () => {
    const onToggle = vi.fn();
    render(<LayerControlPanel layers={INITIAL_AND_PLANNED_LAYERS} onToggleLayer={onToggle} />);

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(5);
    fireEvent.click(checkboxes[0]!);
    expect(onToggle).toHaveBeenCalledWith('ap-state-boundary');
    expect(screen.getByText('Emergency Shelters')).toBeTruthy();
  });
});

describe('GeographyInspector', () => {
  it('explicitly states when official boundaries have not yet been loaded', () => {
    const onReset = vi.fn();
    render(
      <GeographyInspector
        districts={[]}
        mandals={[]}
        villages={[]}
        selectedDistrictId=""
        selectedMandalId=""
        selectedVillageId=""
        searchQuery=""
        searchResults={[]}
        selectedGeography={null}
        onSelectDistrict={() => {}}
        onSelectMandal={() => {}}
        onSelectVillage={() => {}}
        onSearchChange={() => {}}
        onResetOverview={onReset}
      />,
    );

    expect(screen.getByText(/No district boundaries loaded yet/i)).toBeTruthy();
    expect(screen.getByText(/have not yet been imported/i)).toBeTruthy();
    fireEvent.click(screen.getByText('Reset AP Overview'));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('automatically switches to 2D Leaflet fallback when WebGL is disabled', () => {
    render(
      <TrinetraMap
        layers={INITIAL_AND_PLANNED_LAYERS}
        boundaryData={{}}
      />,
    );
    expect(screen.getByTestId('trinetra-map-canvas')).toBeTruthy();
    expect(screen.getByText(/2D Raster Mode \(WebGL Disabled\)/i)).toBeTruthy();
    expect(screen.queryByText(/Could not create a WebGL context/i)).toBeNull();
  });
});
