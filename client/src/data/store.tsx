import NetInfo from '@react-native-community/netinfo';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api, apiConfigured } from './api';
import type { Conversation, EventSummary } from './types';
import { flushUploads, pollProcessing, subscribeUploads, type Processing, type Upload } from './uploads';

export type Toast = { id: number; message: string; action?: { label: string; onPress: () => void } };
export type LoadStatus = 'loading' | 'ready' | 'error' | 'unconfigured';

const UNDO_MS = 5000;
const POLL_MS = 4000;

type Store = {
  status: LoadStatus;
  /** Visible conversations, newest first (FR18). Pending deletes are hidden. */
  conversations: Conversation[];
  /** Events (home structure), newest first. Each groups its conversations. */
  events: EventSummary[];
  get: (id: string) => Conversation | undefined;
  load: () => Promise<void>;
  refresh: () => Promise<void>;
  /** FR19: hidden now, deleted on the server after the undo window. Restored with a message if it fails. */
  remove: (id: string) => void;
  /** FR11: recordings waiting on the phone for internet, and recordings the server is still checking. */
  queued: Upload[];
  processing: Processing[];
  /** Try uploading now (after a transfer or a phone recording). */
  kickUploads: () => void;
  online: boolean;
  toast: Toast | null;
  showToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: () => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LoadStatus>(apiConfigured ? 'loading' : 'unconfigured');
  const [all, setAll] = useState<Conversation[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState<Upload[]>([]);
  const [processing, setProcessing] = useState<Processing[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false)), []);
  useEffect(
    () =>
      subscribeUploads((s) => {
        setQueued(s.queue);
        setProcessing(s.processing);
      }),
    [],
  );

  const fetchList = useCallback(async () => {
    const [cs, es] = await Promise.all([api.listConversations(), api.listEvents()]);
    setAll(cs);
    setEvents(es);
  }, []);

  const load = useCallback(async () => {
    if (!apiConfigured) return;
    setStatus('loading');
    try {
      await fetchList();
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [fetchList]);

  useEffect(() => {
    if (!apiConfigured) return;
    let alive = true;
    Promise.all([api.listConversations(), api.listEvents()])
      .then(([list, evs]) => {
        if (!alive) return;
        setAll(list);
        setEvents(evs);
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

  // Upload worker: whenever online and something is queued.
  const kickUploads = useCallback(() => {
    if (!apiConfigured) return;
    flushUploads()
      .then((n) => {
        if (n > 0) return pollProcessing();
      })
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (online && queued.length) kickUploads();
  }, [online, queued.length, kickUploads]);

  // Poll the server while it is checking consent / summarising.
  useEffect(() => {
    if (!processing.length) return;
    const t = setInterval(() => {
      pollProcessing()
        .then((changed) => {
          if (changed) return fetchList();
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [processing.length, fetchList]);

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
          await api.deleteConversation(id);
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

  const value = useMemo(
    () => ({ status, conversations, events, get, load, refresh, remove, queued, processing, kickUploads, online, toast, showToast, dismissToast }),
    [status, conversations, events, get, load, refresh, remove, queued, processing, kickUploads, online, toast, showToast, dismissToast],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}
