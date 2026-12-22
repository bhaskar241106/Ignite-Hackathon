import * as FileSystem from 'expo-file-system';

const MEDIA_ROOT = `${FileSystem.documentDirectory ?? 'file:///trinetra/'}trinetra-media/`;

/**
 * Copies a temporary camera/gallery URI into persistent application-controlled storage
 * so files survive app restarts and OS cache cleanup.
 */
export async function persistMediaFile(
  sourceUri: string,
  incidentId: string,
  evidenceId: string,
  originalFilename: string,
): Promise<string> {
  const safeName = originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const dir = `${MEDIA_ROOT}${incidentId}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const targetUri = `${dir}${evidenceId}-${safeName}`;

  if (sourceUri === targetUri) return targetUri;
  await FileSystem.copyAsync({ from: sourceUri, to: targetUri });
  return targetUri;
}

export async function verifyPersistedMediaExists(localUri: string): Promise<{
  exists: boolean;
  size: number | null;
}> {
  try {
    const info = await FileSystem.getInfoAsync(localUri);
    if (!info.exists) return { exists: false, size: null };
    return { exists: true, size: typeof info.size === 'number' ? info.size : null };
  } catch {
    return { exists: false, size: null };
  }
}

export async function readPersistedMediaBytes(localUri: string): Promise<Uint8Array> {
  const res = await fetch(localUri);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}
