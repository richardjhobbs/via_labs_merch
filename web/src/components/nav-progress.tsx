'use client';
// Every move between pages shows at once that it has started (founder, 9 Dec 2026: no transition may sit on a
// frozen or blank screen): a thin bar across the top from the click on any in-app link until the new page is on
// screen. Buttons that run an action show their own spinner (SubmitButton); this covers the links.
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export function NavProgress() {
  const path = usePathname(), q = useSearchParams();
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(false); }, [path, q]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      let u: URL; try { u = new URL(a.href, window.location.href); } catch { return; }
      if (u.origin !== window.location.origin || u.pathname.startsWith('/api/')) return;
      if (u.pathname === window.location.pathname && u.search === window.location.search) return;
      setOn(true);
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);
  // never left running: a link that turned out not to move the page clears itself
  useEffect(() => { if (!on) return; const t = setTimeout(() => setOn(false), 12000); return () => clearTimeout(t); }, [on]);
  return on ? <div className="nav-progress" role="progressbar" aria-busy="true" /> : null;
}
