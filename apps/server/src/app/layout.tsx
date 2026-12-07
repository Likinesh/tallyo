import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Tallyo Companion',
  description: 'Read-only personal finance dashboard companion for Tallyo',
  manifest: '/manifest.webmanifest',
};

/** Root Next.js layout for the Tallyo PWA companion. */
export default function RootLayout(props: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          backgroundColor: '#0B1120',
          color: '#F8FAFC',
        }}
      >
        {props.children}
      </body>
    </html>
  );
}
