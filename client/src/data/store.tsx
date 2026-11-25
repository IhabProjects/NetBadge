import NetInfo from '@react-native-community/netinfo';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { repo } from './repo';
import type { Conversation, TransferState } from './types';

export type Toast = { id: number; message: string; action?: { label: string; onPress: () => void } };
export type LoadStatus = 'loading' | 'ready' | 'error';

const UNDO_MS = 5000;

type Store = {
  status: LoadStatus;
  /** Visible conversations, newest first (FR18). Pending deletes are hidden. */
  conversations: Conversation[];
  get: (id: string) => Conversation | undefined;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  /** FR19: hidden now, committed to the repo after the undo window. Restored with a message if it fails. */
  remove: (id: string) => void;
  finishRecording: (startedAt: number, durationSec: number) => Promise<string>;
  transfer: TransferState;
  /** Real network state AND the demo switch. */
  online: boolean;
  demoOnline: boolean;
  setDemoOnline: (v: boolean) => void;
  startTransfer: () => void;
  pendingOnBadge: number;
  toast: Toast | null;
  showToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [all, setAll] = useState<Conversation[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [transfer, setTransfer] = useState<TransferState>({ status: 'idle' });
  const [netOnline, setNetOnline] = useState(true);
  const [demoOnline, setDemoOnlineState] = useState(true);
  const [pendingOnBadge, setPending] = useState(2);
  const [toast, setToast] = useState<Toast | null>(null);
  const demoCount = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const online = netOnline && demoOnline;

  useEffect(() => NetInfo.addEventListener((s) => setNetOnline(s.isConnected !== false)), []);

  const fetchList = useCallback(async () => {
    const list = await repo.listConversations();
    setAll(list);
  }, []);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      await fetchList();
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [fetchList]);

  // Initial load. State is only set from the async callback (status starts as 'loading').
  useEffect(() => {
    let alive = true;
    repo
      .listConversations()
      .then((list) => {
        if (!alive) return;
        setAll(list);
        setStatus('ready');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const showToast = useCallback((t: Omit<Toast, 'id'>) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ ...t, id: Date.now() });
    toastTimer.current = setTimeout(() => setToast(null), UNDO_MS);
  }, []);

  const refresh = useCallback(async () => {
    try {
      await fetchList();
      setStatus('ready');
    } catch {
      showToast({ message: 'Could not refresh. Check your connection.' });
    }
  }, [fetchList, showToast]);

  const conversations = useMemo(() => all.filter((c) => !hidden.has(c.id)), [all, hidden]);
  const get = useCallback((id: string) => conversations.find((c) => c.id === id), [conversations]);

  const unhide = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      n.delete(id);
      return n;
    });

  const remove = useCallback(
    (id: string) => {
      setHidden((h) => new Set(h).add(id));
      const commit = setTimeout(async () => {
        try {
          await repo.deleteConversation(id);
          setAll((cs) => cs.filter((c) => c.id !== id));
          unhide(id);
        } catch {
          unhide(id);
          showToast({ message: 'Could not delete. Nothing was removed. Try again.' });
        }
      }, UNDO_MS);
      showToast({
        message: 'Conversation deleted',
        action: {
          label: 'Undo',
          onPress: () => {
            clearTimeout(commit);
            unhide(id);
          },
        },
      });
    },
    [showToast],
  );

  const finishRecording = useCallback(async (startedAt: number, durationSec: number) => {
    const c = await repo.simulateRecording(demoCount.current++, startedAt, durationSec);
    setAll((cs) => [c, ...cs].sort((a, b) => b.startedAt - a.startedAt));
    return c.id;
  }, []);

  const startTransfer = useCallback(() => {
    const total = pendingOnBadge;
    if (total === 0) return;
    let done = 0;
    setTransfer({ status: 'transferring', done, total });
    const tick = setInterval(() => {
      done += 1;
      if (done >= total) {
        clearInterval(tick);
        setPending(0);
        setTransfer(online ? { status: 'idle' } : { status: 'queued', count: total });
      } else {
        setTransfer({ status: 'transferring', done, total });
      }
    }, 900);
  }, [pendingOnBadge, online]);

  const setDemoOnline = useCallback((v: boolean) => {
    setDemoOnlineState(v);
    if (v) setTransfer((t) => (t.status === 'queued' ? { status: 'idle' } : t));
  }, []);

  const value = useMemo(
    () => ({
      status,
      conversations,
      get,
      load,
      refresh,
      remove,
      finishRecording,
      transfer,
      online,
      demoOnline,
      setDemoOnline,
      startTransfer,
      pendingOnBadge,
      toast,
      showToast,
      dismissToast,
    }),
    [status, conversations, get, load, refresh, remove, finishRecording, transfer, online, demoOnline, setDemoOnline, startTransfer, pendingOnBadge, toast, showToast, dismissToast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
