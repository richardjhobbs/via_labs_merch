'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { markSeen } from './nav-actions';

// one empty set of flags for shells that pass none: a fresh {} each render would reset the state in a loop
export const NO_FLAGS: Record<string, number> = Object.freeze({}) as Record<string, number>;

export const navKey = (seg: string) => seg || 'day';

// New entries since the person last opened a tab (merch.nav_flags); opening the tab clears its flag.
export function useFlags(base: string, tenantId: string | undefined, items: [string, string][], initial: Record<string, number>, mark = true) {
  const path = usePathname();
  const [flags, setFlags] = useState(initial);
  useEffect(() => { setFlags(initial); }, [initial]);
  const active = items.find(([seg]) => (seg ? path.startsWith(`${base}/${seg}`) : path === base))?.[0];
  useEffect(() => {
    if (active === undefined || !tenantId) return;
    const k = navKey(active);
    setFlags((f) => (f[k] ? { ...f, [k]: 0 } : f));
    if (mark) markSeen(tenantId, k).catch(() => null);
  }, [active, tenantId, mark]);
  return { flags, active };
}

export const Gear = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>;

export const Flag = ({ n }: { n?: number }) => (n ? <span className="nav-flag" aria-label={String(n)}>{n > 99 ? '99+' : n}</span> : null);

export function Rail({ base, items, tenantId, flags: initial = NO_FLAGS }: { base: string; items: [string, string][]; tenantId?: string; flags?: Record<string, number> }) {
  const { flags, active } = useFlags(base, tenantId, items, initial);
  return (
    <nav className="flex flex-col gap-0.5">
      {items.map(([seg, label]) => {
        const href = seg ? `${base}/${seg}` : base;
        return <Link key={seg} href={href} className={active === seg ? 'on' : ''}>{label}{seg === 'settings' && <Gear />}<Flag n={flags[navKey(seg)]} /></Link>;
      })}
    </nav>
  );
}
