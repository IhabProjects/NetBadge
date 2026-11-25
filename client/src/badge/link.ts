/**
 * Bluetooth link to one NBeta badge (FR10-FR12). Native module: needs a development build
 * (`npx expo run:android`), not Expo Go. In Expo Go `bleAvailable()` is false and the app says so.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import type { BleManager as BleManagerT, Device, Subscription } from 'react-native-ble-plx';

import { base64ToText, fromBase64, textToBase64 } from './bytes';
import { CTRL, DATA, DEVICE_NAME, parseStatus, SVC, TX, type BadgeStatus } from './protocol';

let manager: BleManagerT | null | undefined;

function getManager(): BleManagerT | null {
  if (manager !== undefined) return manager;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { BleManager } = require('react-native-ble-plx') as typeof import('react-native-ble-plx');
    manager = new BleManager();
  } catch {
    manager = null; // Expo Go / web: native module missing
  }
  return manager;
}

export const bleAvailable = () => getManager() !== null;

export async function bluetoothOn(): Promise<boolean> {
  const m = getManager();
  return !!m && (await m.state()) === 'PoweredOn';
}

export async function requestBlePermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const api = Number(Platform.Version);
  const perms =
    api >= 31
      ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT]
      : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const res = await PermissionsAndroid.requestMultiple(perms);
  return perms.every((p) => res[p] === PermissionsAndroid.RESULTS.GRANTED);
}

type LineWaiter = { test: (l: string) => boolean; resolve: (l: string) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };

export class BadgeLink {
  private subs: Subscription[] = [];
  private waiters: LineWaiter[] = [];
  private onData: ((offset: number, bytes: Uint8Array) => void) | null = null;
  private closed = false;

  private constructor(
    private device: Device,
    private onStatus: (s: BadgeStatus) => void,
    private onClose: () => void,
  ) {}

  /** Scans for the badge (paired one first), connects, subscribes. Bonding happens on the first encrypted write. */
  static async connect(opts: { onStatus: (s: BadgeStatus) => void; onClose: () => void; timeoutMs?: number }): Promise<BadgeLink> {
    const m = getManager();
    if (!m) throw new Error('unsupported');
    const known = await m.connectedDevices([SVC]);
    const device =
      known[0] ??
      (await new Promise<Device>((resolve, reject) => {
        const timer = setTimeout(() => {
          m.stopDeviceScan();
          reject(new Error('not_found'));
        }, opts.timeoutMs ?? 15000);
        m.startDeviceScan([SVC], null, (err, d) => {
          if (err) {
            clearTimeout(timer);
            m.stopDeviceScan();
            reject(err);
          } else if (d && (d.name === DEVICE_NAME || d.localName === DEVICE_NAME || d.serviceUUIDs?.includes(SVC))) {
            clearTimeout(timer);
            m.stopDeviceScan();
            resolve(d);
          }
        });
      }));
    const connected = await device.connect({ requestMTU: 517, timeout: 10000 });
    await connected.discoverAllServicesAndCharacteristics();
    if (Platform.OS === 'android') await connected.requestConnectionPriority(1).catch(() => undefined); // High
    const link = new BadgeLink(connected, opts.onStatus, opts.onClose);
    link.subscribe();
    return link;
  }

  private subscribe() {
    this.subs.push(
      this.device.monitorCharacteristicForService(SVC, TX, (err, c) => {
        if (err || !c?.value) return;
        this.handleLine(base64ToText(c.value).trim());
      }),
      this.device.monitorCharacteristicForService(SVC, DATA, (err, c) => {
        if (err || !c?.value || !this.onData) return;
        const b = fromBase64(c.value);
        if (b.length < 4) return;
        const offset = (b[0]! | (b[1]! << 8) | (b[2]! << 16) | (b[3]! << 24)) >>> 0;
        this.onData(offset, b.subarray(4));
      }),
      this.device.onDisconnected(() => this.close()),
    );
  }

  private handleLine(line: string) {
    const s = parseStatus(line);
    if (s) this.onStatus(s);
    const i = this.waiters.findIndex((w) => w.test(line));
    if (i >= 0) {
      const [w] = this.waiters.splice(i, 1);
      clearTimeout(w!.timer);
      w!.resolve(line);
    }
    for (const l of this.lineListeners) l(line);
  }

  private lineListeners = new Set<(l: string) => void>();

  get id() {
    return this.device.id;
  }

  async send(cmd: string): Promise<void> {
    if (this.closed) throw new Error('disconnected');
    await this.device.writeCharacteristicWithResponseForService(SVC, CTRL, textToBase64(cmd));
  }

  waitLine(test: (l: string) => boolean, timeoutMs = 8000): Promise<string> {
    return new Promise((resolve, reject) => {
      const w: LineWaiter = { test, resolve, reject, timer: setTimeout(() => {
        this.waiters = this.waiters.filter((x) => x !== w);
        reject(new Error('timeout'));
      }, timeoutMs) };
      this.waiters.push(w);
    });
  }

  /** Sends a command and waits for the first matching reply. */
  async ask(cmd: string, test: (l: string) => boolean, timeoutMs?: number): Promise<string> {
    const p = this.waitLine((l) => test(l) || l.startsWith('X '), timeoutMs);
    await this.send(cmd);
    const line = await p;
    if (line.startsWith('X ') && !test(line)) throw new Error(line);
    return line;
  }

  async list(): Promise<string[]> {
    const lines: string[] = [];
    const collect = (l: string) => void (l.startsWith('F ') && lines.push(l));
    this.lineListeners.add(collect);
    try {
      await this.ask('LIST', (l) => l.startsWith('E '), 15000);
    } finally {
      this.lineListeners.delete(collect);
    }
    return lines;
  }

  /**
   * GET one window. Returns the contiguous bytes received from `offset`; stops at the first gap
   * (the caller asks again from there: that is the resume, FR11).
   */
  async getRange(name: string, offset: number, len: number): Promise<Uint8Array> {
    const buf = new Uint8Array(len);
    let have = 0;
    let gap = false;
    this.onData = (off, bytes) => {
      if (gap) return;
      if (off !== offset + have) {
        gap = true;
        return;
      }
      const n = Math.min(bytes.length, len - have);
      buf.set(bytes.subarray(0, n), have);
      have += n;
    };
    try {
      await this.ask(`GET ${name} ${offset} ${len}`, (l) => l.startsWith(`W ${name} `), 30000);
    } catch (e) {
      if (have === 0) throw e;
    } finally {
      this.onData = null;
    }
    return buf.subarray(0, have);
  }

  async disconnect() {
    await this.device.cancelConnection().catch(() => undefined);
    this.close();
  }

  private close() {
    if (this.closed) return;
    this.closed = true;
    for (const s of this.subs) s.remove();
    for (const w of this.waiters) {
      clearTimeout(w.timer);
      w.reject(new Error('disconnected'));
    }
    this.waiters = [];
    this.onClose();
  }
}
