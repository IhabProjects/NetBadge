/**
 * NFR8: audio, transcripts and summaries are encrypted at rest with AES-256-GCM.
 * Layout: 12-byte IV | 16-byte auth tag | ciphertext.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

import { config } from '../config.js';

const key = Buffer.from(config.DATA_KEY, 'base64');

export function encrypt(plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

export function decrypt(blob: Buffer | Uint8Array): Buffer {
  const b = Buffer.from(blob);
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

/** Returns a plain Uint8Array (Prisma Bytes). */
export const encryptJson = (v: unknown): Uint8Array<ArrayBuffer> => new Uint8Array(encrypt(Buffer.from(JSON.stringify(v), 'utf8')));
export const decryptJson = <T>(blob: Buffer | Uint8Array): T => JSON.parse(decrypt(blob).toString('utf8')) as T;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
