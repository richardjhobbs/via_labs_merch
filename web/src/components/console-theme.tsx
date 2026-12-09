'use client';
// Day or night for the VIA console: one button in the header. It shares the merch_theme cookie with the
// workspace, so the console and a workspace opened from it look the same on this browser.
import { useState, useTransition } from 'react';
import { setConsoleTheme } from '@/app/admin/actions';

export function ConsoleTheme({ current }: { current: 'light' | 'dark' | 'system' }) {
  const [val, setVal] = useState(current);
  const [pending, start] = useTransition();
  const dark = val === 'dark';
  const flip = () => { const next = dark ? 'light' : 'dark'; setVal(next); start(() => setConsoleTheme(next)); };
  return (
    <button type="button" className="btn sm" onClick={flip} aria-pressed={dark} aria-busy={pending} title={dark ? 'Switch to day view' : 'Switch to night view'}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
      </svg>
      {dark ? 'Day' : 'Night'}
    </button>
  );
}
