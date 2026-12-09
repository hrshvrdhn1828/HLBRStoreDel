'use client';

import { useEffect } from 'react';

/** Shown when a page breaks. It never says what broke: the details go to the log only. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Page error', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[50vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-xl font-bold text-stone-800">Something went wrong</h1>
      <button type="button" onClick={reset} className="rounded-xl bg-stone-800 px-5 py-2.5 text-sm font-semibold text-white">
        Try again
      </button>
    </div>
  );
}
