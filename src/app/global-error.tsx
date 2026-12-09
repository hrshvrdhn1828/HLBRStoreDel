'use client';

import { useEffect } from 'react';

/** The last resort, when even the page frame breaks. Plain styles, because the site's own may not have loaded. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Application error', error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#f5f5f4', color: '#292524' }}>
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, textAlign: 'center', padding: 16 }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>Something went wrong</h1>
          <button type="button" onClick={reset} style={{ border: 0, borderRadius: 12, background: '#292524', color: '#fff', padding: '10px 20px', fontSize: 14, fontWeight: 600 }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
