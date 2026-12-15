// Several people at one company, each for their own subjects (founder, 15 Dec 2026). A new message goes to the
// contact who handles its subject (contacts.streams), else the main contact, else anyone with an address.
// A reply to an incoming message still goes to the person who wrote it.
export type RouteContact = { id: string; name?: string | null; email: string | null; is_primary: boolean; streams?: string[] | null };

export const validEmail = (e: string | null | undefined) => !!e && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e).trim());

export function pickContact<C extends RouteContact>(cs: C[], stream?: string | null): C | null {
  const mail = cs.filter((c) => validEmail(c.email));
  const byPrimary = (a: C, b: C) => Number(b.is_primary) - Number(a.is_primary);
  if (stream) {
    const hit = mail.filter((c) => (c.streams || []).includes(stream)).sort(byPrimary)[0];
    if (hit) return hit;
  }
  return [...mail].sort(byPrimary)[0] || [...cs].sort(byPrimary)[0] || null;
}

// The others who handle the same subject: offered as CC, never added by themselves.
export function ccFor<C extends RouteContact>(cs: C[], stream: string | null | undefined, toId: string | null): C[] {
  if (!stream) return [];
  return cs.filter((c) => c.id !== toId && validEmail(c.email) && (c.streams || []).includes(stream));
}

// Changing who a message is addressed to swaps the first name in its greeting.
export function regreet(body: string, oldName: string | null | undefined, newName: string | null | undefined): string {
  const o = (oldName || '').trim().split(/\s+/)[0], n = (newName || '').trim().split(/\s+/)[0];
  if (!o || !n || o === n) return body;
  const lines = body.split('\n');
  const i = lines.findIndex((l) => l.trim());
  if (i < 0) return body;
  const esc = o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  lines[i] = lines[i].replace(new RegExp(`(^|[\\s,])${esc}(?=[\\s,，、:]|$)`, 'u'), `$1${n}`);
  return lines.join('\n');
}
