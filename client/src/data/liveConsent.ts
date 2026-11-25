/**
 * Live consent preview for phone recordings: while recording, the audio so far is sent to
 * /v1/live/consent and the server says which voices it heard and what each said.
 * Display only. The finished upload is decided again by the full pipeline.
 * The phone records WAV (iOS) / AAC-ADTS (Android) so a file still being written can be read.
 */
import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio';
import { File, UploadType } from 'expo-file-system';

import { API_URL, apiConfigured, authHeaders } from './api';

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

export const mimeFor = (uri: string) => (uri.endsWith('.wav') ? 'audio/wav' : uri.endsWith('.aac') ? 'audio/aac' : 'audio/mp4');

/** One check of the recording so far. null when offline, busy or the server could not transcribe. */
export async function checkLive(uri: string, seq: number): Promise<LiveResult | null> {
  if (!apiConfigured) return null;
  try {
    const res = await new File(uri).upload(`${API_URL}/v1/live/consent?seq=${seq}`, {
      httpMethod: 'POST',
      uploadType: UploadType.MULTIPART,
      fieldName: 'audio',
      mimeType: mimeFor(uri),
      headers: await authHeaders(),
    });
    if (res.status !== 200) return null;
    return JSON.parse(res.body) as LiveResult;
  } catch {
    return null;
  }
}
