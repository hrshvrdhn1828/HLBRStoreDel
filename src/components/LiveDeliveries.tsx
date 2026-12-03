'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

type Status = 'off' | 'connecting' | 'live' | 'offline' | 'no-internet';

const PING_EVERY_MS = 4 * 60 * 1000; // API Gateway drops a WebSocket that is idle for 10 minutes
const FALLBACK_POLL_MS = 30 * 1000; // while not connected, fall back to refreshing every 30 s
const MAX_BACKOFF_MS = 30 * 1000;
const CONNECT_TIMEOUT_MS = 10 * 1000; // an attempt that hangs (weak or just-switched Wi-Fi) is dropped and retried
// Safety net even while "live": a socket that died silently (laptop sleep, Wi-Fi change) can still look open, so the
// visible page re-reads every minute. One cheap query; it caps the worst-case delay for a missed push.
const SAFETY_REFRESH_MS = 60 * 1000;

// Browsers keep audio silent unless the site is allowed to play sound, or the person has clicked or pressed a key on
// this page (signing in counts). One AudioContext is created, switched on as soon as the browser permits, and reused.
let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    audioCtx ??= new AudioContext();
    return audioCtx;
  } catch {
    return null;
  }
}

const PING = 988; // B5
const PONG = 659; // E5
/** The "ping-pong" alert (as for a new order in the Coord panel): a high note and a lower note, three times over, so it is hard to miss. */
const ALERT = [PING, PONG, PING, PONG, PING, PONG];
/** Any other change to a delivery: one short ping-pong. */
const BEEP = [PING, PONG];

function play(notes: number[]) {
  const ctx = getAudioContext();
  if (!ctx) return;
  void ctx.resume().then(() => {
    if (ctx.state !== 'running') return; // still locked: the on-screen alert shows instead
    notes.forEach((frequency, i) => {
      const start = ctx.currentTime + i * 0.22 + Math.floor(i / 2) * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = frequency;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.5, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  });
}

/**
 * Keeps the delivery list live: listens on the realtime WebSocket and re-reads the orders when one of this executive's
 * deliveries changes, with a short beep. An order new to them, or a giver waiting on a handover floor, gets the longer
 * ping-pong alert; only a new order also gets the "new delivery" banner. If the socket is down it reconnects
 * with backoff (at once when the internet comes back) and, in the meantime, refreshes every 30 s. A phone suspends the
 * page when the screen is locked or the browser is in the background: nothing sounds then, and the list catches up on
 * return.
 */
export default function LiveDeliveries() {
  const router = useRouter();

  const [status, setStatus] = useState<Status>('connecting');
  const [newDeliveries, setNewDeliveries] = useState(0);
  const [soundReady, setSoundReady] = useState(false);

  // Switch sound on without waiting for a click wherever the browser permits it: now, and again when the socket goes
  // live. Where it is still blocked (usual after a reload), any click, tap or key press on the page switches it on.
  useEffect(() => {
    const ctx = getAudioContext();
    if (!ctx) return;
    const sync = () => setSoundReady(ctx.state === 'running');
    // Stays pending (no error) while the browser blocks it, so the state is read from `statechange`.
    const enable = () => void ctx.resume().then(sync, () => {});
    ctx.addEventListener('statechange', sync);
    // A touch only counts as permission once the finger lifts, so listening for the press alone is not enough. Capture
    // phase: a control that stops the event from bubbling still switches the sound on.
    const gestures = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
    gestures.forEach((name) => window.addEventListener(name, enable, true));
    sync();
    enable();
    return () => {
      ctx.removeEventListener('statechange', sync);
      gestures.forEach((name) => window.removeEventListener(name, enable, true));
    };
  }, [status]);

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    if (!navigator.onLine) return; // a refresh that can't reach the server could replace the page with a browser error
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    // A hidden tab throttles timers (a short delay can stretch to a minute), so refresh at once there.
    if (document.visibilityState === 'hidden') {
      router.refresh();
      return;
    }
    refreshTimer.current = setTimeout(() => router.refresh(), 400); // a burst of changes becomes one refresh
  }, [router]);

  useEffect(() => {
    let closed = false;
    let socket: WebSocket | null = null;
    let attempt = 0;
    let pending = false; // an attempt is under way, so don't start a second one
    let generation = 0; // goes up whenever an attempt or socket is abandoned; anything it does later is ignored
    let connectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let quietUntil = 0; // so one change that arrives as several messages sounds once
    const sound = (notes: number[]) => {
      if (notes === BEEP && Date.now() < quietUntil) return;
      quietUntil = Date.now() + 2500;
      play(notes);
    };

    const stopPing = () => {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = null;
    };
    const startPoll = () => {
      if (!pollTimer) pollTimer = setInterval(refresh, FALLBACK_POLL_MS);
    };
    const stopPoll = () => {
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = null;
    };

    function scheduleReconnect() {
      if (closed || retryTimer) return;
      const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) * (0.5 + Math.random() / 2);
      attempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void connect();
      }, delay);
    }

    const cancelRetry = () => {
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    };
    const settle = () => {
      pending = false;
      if (connectTimer) clearTimeout(connectTimer);
      connectTimer = null;
    };
    /** Abandons the current attempt or socket without waiting for the browser to report it closed. */
    const drop = () => {
      generation += 1;
      settle();
      stopPing();
      const ws = socket;
      socket = null;
      ws?.close();
    };
    /** The connection is gone or couldn't be made: say so, refresh on a timer meanwhile, and try again. */
    function lost() {
      if (closed) return;
      drop();
      setStatus(navigator.onLine ? 'offline' : 'no-internet');
      startPoll();
      scheduleReconnect();
    }

    async function connect() {
      if (closed || pending || socket?.readyState === WebSocket.OPEN) return;
      cancelRetry();
      if (!navigator.onLine) return lost();
      drop();
      const mine = generation;
      pending = true;
      connectTimer = setTimeout(lost, CONNECT_TIMEOUT_MS); // covers both the token request and the socket opening
      setStatus(attempt === 0 ? 'connecting' : 'offline');
      try {
        const res = await fetch('/api/realtime/token', { cache: 'no-store' });
        if (closed || mine !== generation) return;
        if (res.status === 401) {
          // The session has ended: sign in again.
          window.location.assign('/login');
          return;
        }
        const config = res.ok ? await res.json() : null;
        if (closed || mine !== generation) return;
        if (!config?.enabled) {
          if (!config) throw new Error('token request failed');
          settle();
          setStatus('off'); // not set up here (dev mode): leave the page as it is
          return;
        }

        const ws = new WebSocket(`${config.url}?token=${encodeURIComponent(config.token)}`);
        socket = ws;
        ws.onopen = () => {
          if (mine !== generation) return;
          settle();
          attempt = 0;
          setStatus('live');
          stopPoll();
          refresh(); // catch up on anything that changed while disconnected
          pingTimer = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ action: 'ping' })), PING_EVERY_MS);
        };
        ws.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            if (message.type !== 'delivery-changed') return;
            if (message.isNew) setNewDeliveries((n) => n + 1);
            sound(message.isNew || message.waiting ? ALERT : BEEP);
            refresh();
          } catch {
            // ignore anything that isn't ours
          }
        };
        ws.onclose = () => {
          if (mine === generation) lost();
        };
        ws.onerror = () => ws.close();
      } catch {
        if (mine === generation) lost();
      }
    }

    const reconnectNow = () => {
      drop();
      attempt = 0;
      void connect();
    };
    window.addEventListener('online', reconnectNow);
    window.addEventListener('offline', lost);

    // A laptop that slept or a tab that was in the background may have a dead socket: check as soon as it is visible.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || closed) return;
      if (socket?.readyState === WebSocket.OPEN) refresh();
      else void connect();
    };
    document.addEventListener('visibilitychange', onVisible);
    const safetyTimer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, SAFETY_REFRESH_MS);

    void connect();
    return () => {
      closed = true;
      clearInterval(safetyTimer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', reconnectNow);
      window.removeEventListener('offline', lost);
      cancelRetry();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      stopPoll();
      drop();
    };
  }, [refresh]);

  const live = status === 'live';

  return (
    <>
      {status !== 'off' && (
        <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-end gap-2 px-4 pt-3">
          {live && !soundReady && <span className="mr-auto text-xs text-amber-600">Tap anywhere to turn on the alert sound</span>}
          <div
            role="status"
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              live ? 'border-grass-200 bg-grass-50 text-grass-700' : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            {live ? 'Live alerts on' : status === 'no-internet' ? 'No internet' : status === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
          </div>
        </div>
      )}

      {newDeliveries > 0 && (
        <button
          type="button"
          onClick={() => {
            setNewDeliveries(0);
            router.push('/');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-lg bg-grass-500 px-4 py-3 text-base font-semibold text-white shadow-lg hover:bg-grass-600"
        >
          {newDeliveries === 1 ? '1 new delivery' : `${newDeliveries} new deliveries`} · tap to view
        </button>
      )}
    </>
  );
}
