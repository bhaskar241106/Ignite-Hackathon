/**
 * Lightweight browser-native ZIP reader supporting STORE (0) and DEFLATE (8)
 * via the Web Streams API (DecompressionStream('deflate-raw')).
 */
export interface ZipEntryData {
  name: string;
  bytes: Uint8Array;
}

export async function readZipEntries(buffer: ArrayBuffer): Promise<ZipEntryData[]> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('utf-8');

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP file (End of Central Directory not found).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries: ZipEntryData[] = [];

  for (let idx = 0; idx < totalEntries; idx++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error('Invalid ZIP Central Directory header.');
    }

    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local header for ${name}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = bytes.slice(dataStart, dataStart + compressedSize);

    let outBytes: Uint8Array;
    if (compressionMethod === 0) {
      outBytes = compressedSlice;
    } else if (compressionMethod === 8) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Browser does not support DecompressionStream("deflate-raw").');
      }
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      void writer.write(compressedSlice).then(() => writer.close());
      const decompressedBuf = await new Response(ds.readable).arrayBuffer();
      outBytes = new Uint8Array(decompressedBuf);
    } else {
      throw new Error(`Unsupported ZIP compression method (${compressionMethod}) for ${name}.`);
    }

    entries.push({ name, bytes: outBytes });
  }

  return entries;
}
