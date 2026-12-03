import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  // The site is in English: browsers set to another language must not translate it (with translate="no" below).
  other: { google: 'notranslate' },
  title: 'HLBR Store Del',
  description: 'Delivery panel for HLBR Store delivery executives',
};

// Force light appearance regardless of the device's dark mode setting.
export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" translate="no">
      <body className="min-h-screen bg-white">{children}</body>
    </html>
  );
}
