import { vi } from 'vitest';

vi.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  hasServicesEnabledAsync: vi.fn().mockResolvedValue(false),
  requestForegroundPermissionsAsync: vi.fn().mockResolvedValue({ status: 'denied', canAskAgain: true }),
  getCurrentPositionAsync: vi.fn(),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: vi.fn().mockResolvedValue({ granted: false }),
  launchCameraAsync: vi.fn().mockResolvedValue({ canceled: true }),
  requestMediaLibraryPermissionsAsync: vi.fn().mockResolvedValue({ granted: false }),
  launchImageLibraryAsync: vi.fn().mockResolvedValue({ canceled: true }),
}));

vi.mock('expo-document-picker', () => ({
  getDocumentAsync: vi.fn().mockResolvedValue({ canceled: true }),
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: vi.fn().mockResolvedValue('mock-sha256-hex'),
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
}));

vi.mock('expo-file-system', () => ({
  documentDirectory: 'file:///mock-docs/',
  makeDirectoryAsync: vi.fn().mockResolvedValue(undefined),
  copyAsync: vi.fn().mockResolvedValue(undefined),
  getInfoAsync: vi.fn().mockResolvedValue({ exists: true, size: 2048 }),
}));

vi.mock('@react-native-community/netinfo', () => ({
  default: {
    addEventListener: vi.fn(() => () => {}),
  },
}));
