import AsyncStorage from '@react-native-async-storage/async-storage';
import { File } from 'expo-file-system';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api } from '@/data/api';
import { dequeue, enqueue, fileCrc, inbox } from '@/data/uploads';

import { BadgeLink, bleAvailable, bluetoothOn, requestBlePermissions } from './link';
import { parseFile, type BadgeFile, type BadgeStatus } from './protocol';

const PAIRED_KEY = 'netbadge.badge.paired.v1';
const WINDOW = 64 * 1024;

export type Conn = 'unsupported' | 'bluetooth_off' | 'disconnected' | 'connecting' | 'connected';
export type Transfer = { file: number; files: number; bytes: number; total: number; name: string };

type Ctx = {
  conn: Conn;
  paired: boolean;
  status: BadgeStatus | null;
  transfer: Transfer | null;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  /** FR11: on request. Resumes partial files; FR12: badge deletes only after our CRC matches. */
  transferAll: () => Promise<number>;
};

const BadgeCtx = createContext<Ctx | null>(null);

const message = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (m === 'not_found') return 'Badge not found. Is it on and close to the phone?';
  if (m === 'permissions') return 'Allow Bluetooth to pair the badge.';
  if (m.includes('busy')) return 'The badge is recording. Transfer after it stops.';
  if (m.includes('disconnected') || m.includes('timeout')) return 'Connection lost. Transfer again to resume.';
  return 'Could not reach the badge. Try again.';
};

export function BadgeProvider({ children, onQueued }: { children: ReactNode; onQueued: () => void }) {
  const supported = bleAvailable();
  const [conn, setConn] = useState<Conn>(supported ? 'disconnected' : 'unsupported');
  const [paired, setPaired] = useState(false);
  const [status, setStatus] = useState<BadgeStatus | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const link = useRef<BadgeLink | null>(null);
  const lastDeclined = useRef<number | null>(null);

  const onStatus = useCallback((s: BadgeStatus) => {
    setStatus(s);
    // R5: count double-press deletions on the badge (a number, no content).
    if (lastDeclined.current !== null && s.declined > lastDeclined.current) api.event('badge_declined', { count: s.declined - lastDeclined.current });
    lastDeclined.current = s.declined;
  }, []);

  const connect = useCallback(async () => {
    if (!supported || link.current) return;
    setError(null);
    if (!(await requestBlePermissions())) {
      setError(message(new Error('permissions')));
      return;
    }
    if (!(await bluetoothOn())) {
      setConn('bluetooth_off');
      return;
    }
    setConn('connecting');
    try {
      const l = await BadgeLink.connect({
        onStatus,
        onClose: () => {
          link.current = null;
          setConn('disconnected');
          setTransfer(null);
        },
      });
      link.current = l;
      await l.ask(`TIME ${Date.now()}`, (x) => x === 'T ok'); // first encrypted write: triggers pairing (FR10)
      await l.ask('STAT', (x) => x.startsWith('S '));
      await AsyncStorage.setItem(PAIRED_KEY, '1');
      setPaired(true);
      setConn('connected');
    } catch (e) {
      await link.current?.disconnect();
      link.current = null;
      setConn('disconnected');
      setError(message(e));
    }
  }, [supported, onStatus]);

  const disconnect = useCallback(async () => {
    await link.current?.disconnect();
    link.current = null;
    setConn('disconnected');
  }, []);

  // Reconnect to the paired badge when the app opens.
  useEffect(() => {
    if (!supported) return;
    AsyncStorage.getItem(PAIRED_KEY).then((v) => {
      if (v !== '1') return;
      setPaired(true);
      void connect();
    });
  }, [supported, connect]);

  const pullOne = useCallback(async (l: BadgeLink, f: BadgeFile, onBytes: (n: number) => void): Promise<boolean> => {
    const part = new File(inbox(), `${f.name}.part`);
    if (!part.exists) part.create();
    let have = part.size ?? 0;
    if (have > f.size) {
      part.delete();
      part.create();
      have = 0;
    }
    onBytes(have);
    let fails = 0;
    while (have < f.size) {
      const chunk = await l.getRange(f.name, have, Math.min(WINDOW, f.size - have)).catch((e: unknown) => {
        if (String(e).includes('busy') || String(e).includes('disconnected')) throw e;
        return new Uint8Array();
      });
      if (chunk.length === 0) {
        if (++fails > 4) throw new Error('timeout');
        continue;
      }
      fails = 0;
      await part.write(chunk, { append: true });
      have += chunk.length;
      onBytes(have);
    }
    const crc = await fileCrc(part);
    const done = new File(inbox(), f.name);
    if (done.exists) done.delete();
    part.rename(f.name);
    const clientUploadId = `badge-${f.name}-${crc}`;
    // Safe on the phone (queued) before the badge is allowed to delete it (FR12).
    await enqueue({ clientUploadId, uri: done.uri, startedAt: f.startedAt ?? Date.now(), source: 'badge', crc32: crc, size: f.size });
    const ack = await l.ask(`ACK ${f.name} ${crc}`, (x) => x === `D ${f.name}` || x === `X crc ${f.name}`, 60000);
    if (ack.startsWith('X crc')) {
      // The phone copy differs from the card: throw it away, the badge keeps its file.
      await dequeue(clientUploadId);
      if (done.exists) done.delete();
      return false;
    }
    return true;
  }, []);

  const transferAll = useCallback(async () => {
    const l = link.current;
    if (!l || transfer) return 0;
    setError(null);
    const t0 = Date.now();
    let moved = 0;
    let bytesDone = 0;
    try {
      await l.ask(`TIME ${Date.now()}`, (x) => x === 'T ok');
      const files = (await l.list()).map(parseFile).filter((f): f is BadgeFile => f !== null);
      const total = files.reduce((n, f) => n + f.size, 0);
      for (let i = 0; i < files.length; i++) {
        const f = files[i]!;
        let ok = false;
        for (let attempt = 0; attempt < 2 && !ok; attempt++) {
          ok = await pullOne(l, f, (have) => setTransfer({ file: i + 1, files: files.length, bytes: bytesDone + have, total, name: f.name }));
        }
        if (!ok) throw new Error('crc');
        bytesDone += f.size;
        moved++;
        onQueued();
      }
      api.event('badge_transfer', { files: moved, bytes: bytesDone, ms: Date.now() - t0 });
      await l.ask('STAT', (x) => x.startsWith('S ')).catch(() => undefined);
    } catch (e) {
      api.event('badge_transfer_failed', { files: moved, bytes: bytesDone, reason: String(e instanceof Error ? e.message : e).slice(0, 40) });
      setError(message(e));
    } finally {
      setTransfer(null);
    }
    return moved;
  }, [transfer, pullOne, onQueued]);

  const value = useMemo(() => ({ conn, paired, status, transfer, error, connect, disconnect, transferAll }), [conn, paired, status, transfer, error, connect, disconnect, transferAll]);
  return <BadgeCtx.Provider value={value}>{children}</BadgeCtx.Provider>;
}

export function useBadge() {
  const c = useContext(BadgeCtx);
  if (!c) throw new Error('useBadge outside BadgeProvider');
  return c;
}
