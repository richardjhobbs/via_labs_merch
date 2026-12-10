'use client';
// The root layout itself failed: no layout, styles or messages, so the upgrade screen brings its own page.
import './globals.css';
import { Upgrading } from '@/components/upgrading';

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body>
        <Upgrading full error={error} retry={() => window.location.reload()} />
      </body>
    </html>
  );
}
