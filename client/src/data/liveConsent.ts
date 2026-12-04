/**
 * Live consent preview for phone recordings: while recording, the audio so far is sent to
 * /v1/live/consent and the server says which voices it heard and what each said.
 * Display only. The finished upload is decided again by the full pipeline.
 * The phone records WAV (iOS) / AAC-ADTS (Android) so a file still being written can be read.
 */
import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio';
import { File, UploadType } from 'expo-file-system';

import { API_URL, apiConfigured, authHeaders, demoMode } from './api';
import { demoLive } from './demo';

export const PHONE_RECORDING: RecordingOptions = {
  extension: '.wav',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 256000,
  isMeteringEnabled: true,
  ios: {
    extension: '.wav',
    outputFormat: IOSOutputFormat.LINEARPCM,
    audioQuality: AudioQuality.HIGH,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  android: { extension: '.aac', outputFormat: 'aac_adts', audioEncoder: 'aac', sampleRate: 16000 },
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

export type LiveVoice = { speaker: string; stance: 'yes' | 'no' | 'none'; quote: string; t: number };
export type LiveResult = { voices: LiveVoice[]; decision: 'agreed' | 'declined' | 'unclear'; reason: string | null; basis: string };
export type QuickResult = { said: 'yes' | 'no' | 'none'; quote: string; yesCount?: number };

export const mimeFor = (uri: string) => (uri.endsWith('.wav') ? 'audio/wav' : uri.endsWith('.aac') ? 'audio/aac' : 'audio/mp4');

/**
 * One check of the recording so far. "fast" = words only (~1-2 s), "voices" = speaker-labelled (slower).
 * `skip` = seconds of announcement the server can ignore. null when offline, busy or failed.
 */
export async function checkLive(uri: string, seq: number, mode: 'fast', skip: number): Promise<QuickResult | null>;
export async function checkLive(uri: string, seq: number, mode: 'voices', skip: number): Promise<LiveResult | null>;
export async function checkLive(uri: string, seq: number, mode: 'fast' | 'voices', skip: number): Promise<QuickResult | LiveResult | null> {
  if (demoMode) return demoLive(uri, mode);
  if (!apiConfigured) return null;
  try {
    const res = await new File(uri).upload(`${API_URL}/v1/live/consent?seq=${seq}&mode=${mode}&skip=${skip}`, {
      httpMethod: 'POST',
      uploadType: UploadType.MULTIPART,
      fieldName: 'audio',
      mimeType: mimeFor(uri),
      headers: await authHeaders(),
    });
    if (res.status !== 200) return null;
    return JSON.parse(res.body) as QuickResult | LiveResult;
  } catch {
    return null;
  }
}

/** Snapshot of the take so far. The server starts consent / transcription while people are still talking. */
export async function warmPrep(uri: string, prepId: string, untilSec: number): Promise<void> {
  if (!apiConfigured || demoMode) return;
  try {
    await new File(uri).upload(`${API_URL}/v1/live/prep?prepId=${encodeURIComponent(prepId)}&untilSec=${untilSec}`, {
      httpMethod: 'POST',
      uploadType: UploadType.MULTIPART,
      fieldName: 'audio',
      mimeType: mimeFor(uri),
      headers: await authHeaders(),
    });
  } catch {
    // next 30 s tick retries; Stop still runs the full pipeline
  }
}
