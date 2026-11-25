/** NBeta Bluetooth protocol. Must match firmware/src/config.h and firmware/README.md. */
export const SVC = '6e420001-b5a3-f393-e0a9-e50e24dc4e42';
export const CTRL = '6e420002-b5a3-f393-e0a9-e50e24dc4e42';
export const TX = '6e420003-b5a3-f393-e0a9-e50e24dc4e42';
export const DATA = '6e420004-b5a3-f393-e0a9-e50e24dc4e42';
export const DEVICE_NAME = 'NBeta';

export type BadgeStatus = { recording: boolean; files: number; battery: number | null; clockSet: boolean; sdOk: boolean; declined: number; firmware: string };
export type BadgeFile = { name: string; size: number; startedAt: number | null; seconds: number };

export function parseStatus(line: string): BadgeStatus | null {
  if (!line.startsWith('S ')) return null;
  const kv = Object.fromEntries(line.slice(2).split(' ').map((p) => p.split('=') as [string, string]));
  const batt = Number(kv.batt);
  return {
    recording: kv.rec === '1',
    files: Number(kv.files ?? 0),
    battery: Number.isFinite(batt) && batt >= 0 ? batt : null,
    clockSet: kv.sync === '1',
    sdOk: kv.sd !== '0',
    declined: Number(kv.declined ?? 0),
    firmware: kv.v ?? '?',
  };
}

export function parseFile(line: string): BadgeFile | null {
  const m = /^F (\S+\.wav) (\d+) (-?\d+) (\d+)$/.exec(line);
  if (!m) return null;
  const start = Number(m[3]);
  return { name: m[1]!, size: Number(m[2]), startedAt: start > 0 ? start : null, seconds: Number(m[4]) };
}
