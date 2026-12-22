import * as Location from 'expo-location';

export type LocationAcquisitionStatus =
  | 'idle'
  | 'acquiring'
  | 'granted'
  | 'permission_denied'
  | 'permanently_denied'
  | 'gps_disabled'
  | 'timeout'
  | 'unavailable';

export interface GpsReading {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  acquiredAt: string;
}

export interface LocationAcquisitionResult {
  status: LocationAcquisitionStatus;
  reading: GpsReading | null;
  message: string;
}

export async function acquireDeviceLocation(timeoutMs = 10000): Promise<LocationAcquisitionResult> {
  try {
    const servicesEnabled = await Location.hasServicesEnabledAsync();
    if (!servicesEnabled) {
      return {
        status: 'gps_disabled',
        reading: null,
        message: 'Device GPS/Location services are disabled. Enable GPS or enter coordinates manually.',
      };
    }

    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') {
      if (!perm.canAskAgain) {
        return {
          status: 'permanently_denied',
          reading: null,
          message:
            'Location permission was permanently denied. Enable it in Android Settings or enter coordinates manually.',
        };
      }
      return {
        status: 'permission_denied',
        reading: null,
        message: 'Location permission is required to tag incident coordinates automatically.',
      };
    }

    const posPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('LOCATION_TIMEOUT')), timeoutMs),
    );

    const pos = await Promise.race([posPromise, timeoutPromise]);
    return {
      status: 'granted',
      reading: {
        latitude: Number(pos.coords.latitude.toFixed(6)),
        longitude: Number(pos.coords.longitude.toFixed(6)),
        accuracyMeters:
          pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : null,
        acquiredAt: new Date(pos.timestamp).toISOString(),
      },
      message: 'Location acquired.',
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'LOCATION_TIMEOUT') {
      return {
        status: 'timeout',
        reading: null,
        message: 'GPS acquisition timed out. Retry outdoors or enter coordinates manually.',
      };
    }
    return {
      status: 'unavailable',
      reading: null,
      message: err instanceof Error ? err.message : 'Unable to acquire device location.',
    };
  }
}
