import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Crypto from 'expo-crypto';
import { validateMediaForBucket } from '@trinetra/api-client';

export interface CapturedMediaAttachment {
  evidenceId: string;
  uri: string;
  fileName: string;
  mediaType: 'photo' | 'video' | 'audio';
  mimeType: string;
  byteSize: number;
  capturedAt: string;
  checksumSha256: string | null;
  uploadState: 'pending' | 'uploading' | 'uploaded' | 'failed';
  uploadError?: string | undefined;
}

export async function computeUriSha256(uri: string): Promise<string | null> {
  try {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const hex = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      Array.from(bytes.slice(0, 65536))
        .map((b) => String.fromCharCode(b))
        .join(''),
    );
    return hex;
  } catch {
    return null;
  }
}

export async function readUriBytes(uri: string): Promise<Uint8Array> {
  const res = await fetch(uri);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function capturePhotoFromCamera(): Promise<{
  status: 'captured' | 'cancelled' | 'permission_denied' | 'error';
  attachment?: CapturedMediaAttachment;
  message?: string;
}> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) {
    return {
      status: 'permission_denied',
      message: 'Camera permission is required to capture field photographs.',
    };
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.85,
  });

  if (result.canceled || !result.assets?.[0]) {
    return { status: 'cancelled' };
  }

  const asset = result.assets[0];
  const mimeType = asset.mimeType ?? 'image/jpeg';
  const byteSize = asset.fileSize ?? 1024;
  const check = validateMediaForBucket('photo', mimeType, byteSize);
  if (!check.valid) {
    return { status: 'error', message: check.error ?? 'Invalid photo file' };
  }

  const evidenceId = globalThis.crypto?.randomUUID?.() ?? `ev-${Date.now()}`;
  return {
    status: 'captured',
    attachment: {
      evidenceId,
      uri: asset.uri,
      fileName: asset.fileName ?? `field-photo-${Date.now()}.jpg`,
      mediaType: 'photo',
      mimeType,
      byteSize,
      capturedAt: new Date().toISOString(),
      checksumSha256: await computeUriSha256(asset.uri),
      uploadState: 'pending',
    },
  };
}

export async function pickMediaFromGallery(): Promise<{
  status: 'selected' | 'cancelled' | 'permission_denied' | 'error';
  attachments?: CapturedMediaAttachment[];
  message?: string;
}> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return {
      status: 'permission_denied',
      message: 'Gallery permission is required to attach existing field media.',
    };
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    quality: 0.85,
  });

  if (result.canceled || !result.assets?.length) {
    return { status: 'cancelled' };
  }

  const attachments: CapturedMediaAttachment[] = [];
  for (const asset of result.assets) {
    const mediaType: 'photo' | 'video' = asset.type === 'video' ? 'video' : 'photo';
    const mimeType = asset.mimeType ?? (mediaType === 'video' ? 'video/mp4' : 'image/jpeg');
    const byteSize = asset.fileSize ?? 1024;
    const check = validateMediaForBucket(mediaType, mimeType, byteSize);
    if (!check.valid) {
      return { status: 'error', message: check.error ?? 'Unsupported gallery file' };
    }
    const evidenceId = globalThis.crypto?.randomUUID?.() ?? `ev-${Date.now()}-${attachments.length}`;
    attachments.push({
      evidenceId,
      uri: asset.uri,
      fileName: asset.fileName ?? `gallery-${mediaType}-${Date.now()}`,
      mediaType,
      mimeType,
      byteSize,
      capturedAt: new Date().toISOString(),
      checksumSha256: await computeUriSha256(asset.uri),
      uploadState: 'pending',
    });
  }

  return { status: 'selected', attachments };
}

export async function pickAudioAttachment(): Promise<{
  status: 'selected' | 'cancelled' | 'error';
  attachment?: CapturedMediaAttachment;
  message?: string;
}> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['audio/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.[0]) {
    return { status: 'cancelled' };
  }

  const asset = result.assets[0];
  const mimeType = asset.mimeType ?? 'audio/mpeg';
  const byteSize = asset.size ?? 1024;
  const check = validateMediaForBucket('audio', mimeType, byteSize);
  if (!check.valid) {
    return { status: 'error', message: check.error ?? 'Unsupported audio file' };
  }

  const evidenceId = globalThis.crypto?.randomUUID?.() ?? `ev-${Date.now()}`;
  return {
    status: 'selected',
    attachment: {
      evidenceId,
      uri: asset.uri,
      fileName: asset.name,
      mediaType: 'audio',
      mimeType,
      byteSize,
      capturedAt: new Date().toISOString(),
      checksumSha256: await computeUriSha256(asset.uri),
      uploadState: 'pending',
    },
  };
}
