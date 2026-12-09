'use client';

import { useEffect, useRef, useState } from 'react';
import { safeMessage } from '@/lib/userError';

const SDK_URL = 'https://sdk.cashfree.com/js/v3/cashfree.js';
/** If the QR hasn't appeared by now, offer the other ways to pay. */
const READY_TIMEOUT_MS = 20_000;

interface QrComponent {
  on: (event: string, callback: (data?: { error?: unknown }) => void) => void;
  mount: (target: HTMLElement) => void;
  destroy: () => void;
}
interface CashfreeJs {
  create: (name: 'upiQr', options: { values: { size: string } }) => QrComponent;
  pay: (options: { paymentMethod: QrComponent; paymentSessionId: string; redirect: 'if_required' }) => Promise<{ error?: { message?: string } }>;
}
declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' | 'production' }) => CashfreeJs;
  }
}

/** Cashfree's script must come from their CDN; loaded the first time a QR is needed. */
function loadCashfree() {
  return new Promise<NonNullable<Window['Cashfree']>>((resolve, reject) => {
    if (window.Cashfree) return resolve(window.Cashfree);
    const script = document.createElement('script');
    script.src = SDK_URL;
    script.onload = () => (window.Cashfree ? resolve(window.Cashfree) : reject(new Error('Could not load Cashfree')));
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load Cashfree. Check your connection.'));
    };
    document.body.appendChild(script);
  });
}

/**
 * Cashfree's own UPI QR component for one payment session, drawn on this screen (no seamless / S2S approval needed,
 * unlike asking their server for the QR image). It only shows the QR: whether the order is paid is read from our
 * server, never from this component.
 */
export default function CashfreeUpiQr({
  sessionId,
  mode,
  onFinished,
  onError,
}: {
  sessionId: string;
  mode: 'sandbox' | 'production';
  /** Cashfree says the attempt is over: worth checking the order now. */
  onFinished: () => void;
  onError: (message: string) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // The latest callbacks, without restarting the QR when the parent re-renders.
  const callbacks = useRef({ onFinished, onError });
  callbacks.current = { onFinished, onError };

  useEffect(() => {
    let cancelled = false;
    let component: QrComponent | undefined;
    const fail = (message: string) => !cancelled && callbacks.current.onError(message);
    const timer = setTimeout(() => fail('The QR did not appear'), READY_TIMEOUT_MS);

    loadCashfree()
      .then((factory) => {
        if (cancelled || !holder.current) return;
        const cashfree = factory({ mode });
        const qr = cashfree.create('upiQr', { values: { size: '240px' } });
        component = qr;
        qr.on('loaderror', (data) => {
          clearTimeout(timer);
          fail(`The QR could not be loaded${data?.error ? `: ${JSON.stringify(data.error)}` : ''}`);
        });
        qr.on('ready', () => {
          if (cancelled) return;
          clearTimeout(timer);
          setReady(true);
          cashfree
            .pay({ paymentMethod: qr, paymentSessionId: sessionId, redirect: 'if_required' })
            .then((result) => {
              if (cancelled) return;
              if (result?.error) {
                console.error('Cashfree reported an error', result.error);
                fail('The payment did not go through');
              }
              else callbacks.current.onFinished();
            })
            .catch((err) => fail(safeMessage(err)));
        });
        qr.mount(holder.current);
      })
      .catch((err) => {
        clearTimeout(timer);
        fail(safeMessage(err));
      });

    return () => {
      cancelled = true;
      clearTimeout(timer);
      try {
        component?.destroy();
      } catch {
        // already gone
      }
    };
  }, [sessionId, mode]);

  return (
    <div className="flex min-h-[240px] w-full flex-col items-center justify-center">
      {!ready && <p className="text-sm text-stone-500">Loading the QR…</p>}
      <div ref={holder} />
    </div>
  );
}
