'use client';
// A link to #q-12 opens that row of the approval queue (a <details>) and brings it into view: the mailbox list
// keeps every row shut until a person presses it, so a link from chat, My day or a redirect has to open its own.
import { useEffect } from 'react';

export function OpenHash() {
  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.slice(1)); if (!id) return;
      const el = document.getElementById(id);
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    };
    go(); addEventListener('hashchange', go);
    return () => removeEventListener('hashchange', go);
  }, []);
  return null;
}
