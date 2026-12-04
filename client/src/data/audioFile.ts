// Audio files on every platform. Native: expo-file-system. Web: the browser recorder gives a blob: URL;
// finished takes stay in memory (keyed "mem:<id>") until the server has them, then they are dropped.
import { File, UploadType } from 'expo-file-system';
import { Platform } from 'react-native';

import { crc32, crcHex } from '@/badge/bytes';

export const isWeb = Platform.OS === 'web';
const mem = new Map<string, Blob>();

async function blobFor(uri: string): Promise<Blob> {
  const kept = mem.get(uri);
  if (kept) return kept;
  return (await fetch(uri)).blob();
}

/** POST one audio file as multipart field "audio". Returns status and body text; throws when offline. */
export async function postAudio(uri: string, url: string, mimeType: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  if (isWeb) {
    const blob = await blobFor(uri);
    const form = new FormData();
    form.append('audio', blob, blob.type.includes('webm') ? 'audio.webm' : 'audio.m4a');
    const res = await fetch(url, { method: 'POST', body: form, headers });
    return { status: res.status, body: await res.text() };
  }
  const res = await new File(uri).upload(url, { httpMethod: 'POST', uploadType: UploadType.MULTIPART, fieldName: 'audio', mimeType, headers });
  return { status: res.status, body: res.body };
}

/** Web: keep a finished take in memory. Returns its key, size and CRC-32. */
export async function keepWebTake(srcUri: string, id: string): Promise<{ uri: string; size: number; crc32: string }> {
  const blob = await blobFor(srcUri);
  if (blob.size === 0) throw new Error('empty_recording');
  const key = `mem:${id}`;
  mem.set(key, blob);
  const crc = crcHex(crc32(new Uint8Array(await blob.arrayBuffer()), 0));
  return { uri: key, size: blob.size, crc32: crc };
}

export const webTakeExists = (uri: string) => mem.has(uri);
export const dropWebTake = (uri: string) => {
  mem.delete(uri);
};
