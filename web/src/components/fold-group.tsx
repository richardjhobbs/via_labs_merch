'use client';
// Folding cards (founder, 15 Dec 2026): every card in a group shows only its heading row with an arrow at the
// right; pressing the heading opens that card and closes the one that was open, so one section is open at a time.
// The cards stay plain server-rendered cards: the group marks them (CSS in globals.css, "Folding cards"), a card
// with data-nofold always stays open. Before the script runs, only the card the server names as `initial` shows
// its body, so the page never opens in full and then snaps shut. A link to #id (or a page loaded with one) opens
// that card.
import { useEffect, useRef, type ReactNode } from 'react';

const CARDS = ':scope > .card:not([data-nofold]), :scope > div:not(.card) > .card:not([data-nofold])';
const SKIP = 'a, button, input, select, textarea, label, summary, [role="button"]:not([data-fold-head])';

export function FoldGroup({ id, initial, className, children }: { id: string; initial?: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current; if (!root) return;
    const cards = () => Array.from(root.querySelectorAll<HTMLElement>(CARDS));
    const keyOf = (c: HTMLElement) => c.id || (c.parentElement !== root ? c.parentElement?.id : '') || (c.firstElementChild?.textContent || '').trim().slice(0, 60);
    const find = (key: string) => cards().find((c) => keyOf(c) === key || c.id === key || c.parentElement?.id === key) || null;
    let open: string | null = null;
    const apply = () => {
      for (const c of cards()) {
        const on = open != null && keyOf(c) === open;
        if (c.hasAttribute('data-open') !== on) c.toggleAttribute('data-open', on);
        const h = c.firstElementChild as HTMLElement | null;
        if (h && !h.hasAttribute('data-fold-head')) { h.setAttribute('data-fold-head', ''); h.setAttribute('role', 'button'); h.tabIndex = 0; }
        if (h && h.getAttribute('aria-expanded') !== String(on)) h.setAttribute('aria-expanded', String(on));
      }
    };
    const fromHash = () => { const h = decodeURIComponent(location.hash.slice(1)); return h ? find(h) : null; };
    const start = fromHash() || (initial ? find(initial) : null) || cards()[0] || null;
    open = start ? keyOf(start) : null;
    apply(); root.setAttribute('data-ready', '');
    const toggle = (c: HTMLElement) => { const k = keyOf(c); open = open === k ? null : k; apply(); };
    const headOf = (e: Event) => {
      const t = e.target as HTMLElement | null; if (!t || t.closest(SKIP)) return null;
      const h = t.closest<HTMLElement>('[data-fold-head]'); const c = h?.parentElement;
      return h && c && cards().includes(c) ? c : null;
    };
    const onClick = (e: MouseEvent) => { const c = headOf(e); if (c) toggle(c); };
    const onKey = (e: KeyboardEvent) => { if (e.key !== 'Enter' && e.key !== ' ') return; const t = e.target as HTMLElement; if (!t.hasAttribute('data-fold-head')) return; const c = t.parentElement; if (c && cards().includes(c)) { e.preventDefault(); toggle(c); } };
    // a link to a card on this page (the next-step button, #samples) opens it, also when the hash is already set
    const openTo = (c: HTMLElement) => { open = keyOf(c); apply(); requestAnimationFrame(() => c.scrollIntoView({ block: 'start', behavior: 'smooth' })); };
    const onHash = () => { const c = fromHash(); if (c) openTo(c); };
    const onDocClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href*="#"]'); if (!a) return;
      const u = new URL(a.href, location.href); if (u.pathname !== location.pathname) return;
      const c = find(decodeURIComponent(u.hash.slice(1))); if (c) setTimeout(() => openTo(c), 0);
    };
    // a server refresh can replace a card: keep the open one open
    const mo = new MutationObserver(apply); mo.observe(root, { childList: true, subtree: true });
    root.addEventListener('click', onClick); root.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', onHash); document.addEventListener('click', onDocClick);
    return () => { mo.disconnect(); root.removeEventListener('click', onClick); root.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', onHash); document.removeEventListener('click', onDocClick); };
  }, [initial]);
  // before the script runs, every card but the initial one shows only its heading
  const F = `:is(#${id} > .card, #${id} > div:not(.card) > .card):not([data-nofold])`;
  const pre = `#${id}:not([data-ready]) ${F}${initial ? `:not(#${initial}):not(#${initial} > .card)` : ':not(:first-child)'} > :not(:first-child) { display: none }`;
  return <div ref={ref} id={id} className={`fold-group ${className || ''}`}><style>{pre}</style>{children}</div>;
}
