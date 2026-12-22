import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { validateMediaForBucket } from '@trinetra/api-client';
import { acquireDeviceLocation } from '../src/services/locationService';
import { ReportIncidentScreen } from '../src/screens/ReportIncidentScreen';

const mockHasServices = vi.fn();
const mockReqLocationPerm = vi.fn();
const mockGetCurrentPos = vi.fn();

vi.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  hasServicesEnabledAsync: () => mockHasServices(),
  requestForegroundPermissionsAsync: () => mockReqLocationPerm(),
  getCurrentPositionAsync: () => mockGetCurrentPos(),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
  launchCameraAsync: vi.fn().mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///photo.jpg', fileName: 'bridge.jpg', mimeType: 'image/jpeg', fileSize: 2048 }],
  }),
  requestMediaLibraryPermissionsAsync: vi.fn().mockResolvedValue({ granted: true }),
  launchImageLibraryAsync: vi.fn().mockResolvedValue({ canceled: true }),
}));

vi.mock('expo-document-picker', () => ({
  getDocumentAsync: vi.fn().mockResolvedValue({ canceled: true }),
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: vi.fn().mockResolvedValue('mock-sha256-hex'),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('P07 GPS Location Service', () => {
  it('handles GPS disabled, permission denied, and successful acquisition', async () => {
    mockHasServices.mockResolvedValueOnce(false);
    const disabled = await acquireDeviceLocation();
    expect(disabled.status).toBe('gps_disabled');

    mockHasServices.mockResolvedValueOnce(true);
    mockReqLocationPerm.mockResolvedValueOnce({ status: 'denied', canAskAgain: true });
    const denied = await acquireDeviceLocation();
    expect(denied.status).toBe('permission_denied');

    mockHasServices.mockResolvedValueOnce(true);
    mockReqLocationPerm.mockResolvedValueOnce({ status: 'granted', canAskAgain: true });
    mockGetCurrentPos.mockResolvedValueOnce({
      coords: { latitude: 16.5062, longitude: 80.648, accuracy: 8.4 },
      timestamp: 1797934453000,
    });
    const ok = await acquireDeviceLocation();
    expect(ok.status).toBe('granted');
    expect(ok.reading?.accuracyMeters).toBe(8);
  });
});

describe('P07 Media & Storage Validation', () => {
  it('rejects unsupported MIME types and oversized files', () => {
    expect(validateMediaForBucket('photo', 'image/jpeg', 1024).valid).toBe(true);
    expect(validateMediaForBucket('photo', 'application/x-msdownload', 1024).valid).toBe(false);
    expect(validateMediaForBucket('photo', 'image/jpeg', 20 * 1024 * 1024).valid).toBe(false);
    expect(validateMediaForBucket('audio', 'audio/mpeg', 5000).valid).toBe(true);
  });
});

describe('P07 Partial Failure & Safe Retry in ReportIncidentScreen', () => {
  it('captures GPS, attaches camera photo, handles failed upload, and retries without duplicating incident', async () => {
    mockHasServices.mockResolvedValue(true);
    mockReqLocationPerm.mockResolvedValue({ status: 'granted', canAskAgain: true });
    mockGetCurrentPos.mockResolvedValue({
      coords: { latitude: 16.5062, longitude: 80.648, accuracy: 5 },
      timestamp: 1797934453000,
    });

    const onSubmitDraft = vi.fn().mockResolvedValue(undefined);
    const onUploadAttachment = vi
      .fn()
      .mockRejectedValueOnce(new Error('Network interrupted'))
      .mockResolvedValueOnce(undefined);

    render(
      <ReportIncidentScreen
        categories={[{ id: 'cat-1', code: 'flooding', display_name: 'Flood' }]}
        canReport={true}
        reporterName="Field Officer"
        onSubmitDraft={onSubmitDraft}
        onUploadAttachment={onUploadAttachment}
      />,
    );

    fireEvent.click(screen.getByText('Capture Current GPS'));
    await screen.findByText(/Reported accuracy: ±5 m/i);

    fireEvent.click(screen.getByText('Camera Photo'));
    await screen.findByText('Preview Captured Photograph');
    fireEvent.click(screen.getByText('Confirm Photo'));

    fireEvent.change(screen.getByLabelText('Incident Title'), {
      target: { value: 'Godavari Flood Breach' },
    });
    fireEvent.click(screen.getByText('Flood'));
    fireEvent.change(screen.getByLabelText('Incident Description'), {
      target: { value: 'Road inundated and culvert damaged.' },
    });
    fireEvent.click(screen.getByText('Review Report'));

    fireEvent.click(screen.getByText('Confirm & Submit'));
    await screen.findByText(/one or more media uploads failed/i);
    expect(onSubmitDraft).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Retry Failed Uploads'));
    await screen.findByText(/Incident and all evidence successfully submitted/i);
    // Incident was NOT recreated on retry
    expect(onSubmitDraft).toHaveBeenCalledTimes(1);
    expect(onUploadAttachment).toHaveBeenCalledTimes(2);
  });
});
