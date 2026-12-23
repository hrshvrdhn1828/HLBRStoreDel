'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CashfreeUpiQr from '@/components/CashfreeUpiQr';
import { safeMessage } from '@/lib/userError';

const POLL_MS = 3000;

const primary = 'rounded-md bg-grass-500 px-3 py-2 text-sm font-semibold text-white hover:bg-grass-600 disabled:opacity-60';
const secondary = 'rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60';

type Step = 'start' | 'choose' | 'upi' | 'cash';

/**
 * Taking payment at the door: "Collect Payment", then UPI (a QR for this order, confirmed by Cashfree) or cash
 * (confirmed by the rider). Once the order is paid the page re-reads it and the passcode form takes this one's place.
 */
export default function CollectPayment({ orderId, amount }: { orderId: string; amount: number }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>('start');
  const [qr, setQr] = useState<{ sessionId?: string; mode?: 'sandbox' | 'production'; dev?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const call = useCallback(
    async (path: string, init?: RequestInit) => {
      const res = await fetch(`/api/orders/${orderId}/${path}`, { cache: 'no-store', ...init });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      return data;
    },
    [orderId]
  );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(safeMessage(err));
      router.refresh(); // e.g. it turned out to be paid already
    } finally {
      setBusy(false);
    }
  }

  // The customer's Pay Now is closed first; only then are UPI and Cash offered.
  const startCollecting = () =>
    void run(async () => {
      const data = await call('payment/start', { method: 'POST' });
      if (data.paid) router.refresh();
      else setStep('choose');
    });

  function showQr() {
    setStep('upi');
    setQr(null);
    void run(async () => {
      const data = await call('payment/qr', { method: 'POST' });
      if (data.paid) router.refresh();
      else setQr(data);
    });
  }

  const record = (paymentChannel: 'cash' | 'upi') =>
    void run(async () => {
      await call('payment', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentChannel }) });
      router.refresh();
    });

  const checkPaid = useCallback(() => {
    call('payment')
      .then((data) => data.paid && router.refresh())
      .catch(() => {}); // a weak signal: the next check tries again
  }, [call, router]);

  // While the QR is up, keep asking whether it has been paid.
  useEffect(() => {
    if (step !== 'upi' || !qr) return;
    const timer = setInterval(checkPaid, POLL_MS);
    return () => clearInterval(timer);
  }, [step, qr, checkPaid]);

  function back() {
    setStep('choose');
    setQr(null);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-2 border-t border-stone-300 pt-3">
      {step === 'start' && (
        <button type="button" onClick={startCollecting} disabled={busy} className={primary}>
          {busy ? 'Starting…' : `Collect Payment ₹${amount}`}
        </button>
      )}

      {step === 'choose' && (
        <>
          <p className="text-xs font-medium text-stone-600">How does the customer want to pay ₹{amount}?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={showQr} className={primary}>
              UPI
            </button>
            <button type="button" onClick={() => setStep('cash')} className={primary}>
              Cash
            </button>
          </div>
        </>
      )}

      {step === 'cash' && (
        <>
          <p className="text-sm text-stone-700">Have you received ₹{amount} in cash?</p>
          <button type="button" onClick={() => record('cash')} disabled={busy} className={primary}>
            {busy ? 'Saving…' : `Yes, ₹${amount} received`}
          </button>
          <button type="button" onClick={back} disabled={busy} className={secondary}>
            Back
          </button>
        </>
      )}

      {step === 'upi' && (
        <div className="flex flex-col items-center gap-2">
          {qr ? (
            <>
              <p className="text-sm font-semibold text-stone-800">Ask the customer to scan and pay ₹{amount}</p>
              {qr.dev ? (
                <button type="button" onClick={() => record('upi')} disabled={busy} className={secondary}>
                  DEV: mark paid
                </button>
              ) : (
                <CashfreeUpiQr
                  sessionId={qr.sessionId!}
                  mode={qr.mode!}
                  onFinished={checkPaid}
                  onError={(message) => {
                    setQr(null);
                    setError(message);
                  }}
                />
              )}
              <p className="text-center text-xs text-stone-500">
                Waiting for the payment… this closes by itself once it is received. The customer’s own Pay Now is now off:
                they pay this QR.
              </p>
            </>
          ) : busy ? (
            <p className="py-8 text-sm text-stone-500">Starting the payment…</p>
          ) : (
            <>
              <button type="button" onClick={showQr} className={`${primary} w-full`}>
                Try the QR again
              </button>
              <button
                type="button"
                onClick={() => window.confirm(`Has ₹${amount} reached the store's UPI QR? Check before confirming.`) && record('upi')}
                className={`${secondary} w-full`}
              >
                Customer paid the store&apos;s UPI QR
              </button>
            </>
          )}
          <button type="button" onClick={back} disabled={busy} className="text-xs text-stone-500 underline">
            Back
          </button>
        </div>
      )}

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
