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

// What a greeting calls a contact: the first name, or for a name saved with a title ("Mr. Phuong") the title with
// the name, never the title alone (22 Dec 2026: drafts opened "Xin chào Mr.,").
const TITLE = /^(mr|mrs|ms|mx|miss|mdm|madam|dr|prof|sir|herr|frau|sr|sra|ông|bà)\.?$/iu;
export function calledBy(name: string | null | undefined): { title: string; first: string; called: string } {
  const w = (name || '').trim().split(/\s+/).filter(Boolean);
  // "Mr.Phuong" typed without the space is the same name
  const joined = w[0]?.match(/^(mr|mrs|ms|mdm|dr)\.(\p{L}.*)$/iu);
  if (joined) w.splice(0, 1, `${joined[1]}.`, joined[2]);
  if (!w.length) return { title: '', first: '', called: '' };
  if (!TITLE.test(w[0])) return { title: '', first: w[0], called: w[0] };
  if (w.length < 2) return { title: w[0], first: '', called: '' };
  return { title: w[0], first: w[1], called: w.join(' ') };
}

// Changing who a message is addressed to swaps the name in its greeting.
export function regreet(body: string, oldName: string | null | undefined, newName: string | null | undefined): string {
  const o = calledBy(oldName).called, n = calledBy(newName).called;
  if (!o || !n || o === n) return body;
  const lines = body.split('\n');
  const i = lines.findIndex((l) => l.trim());
  if (i < 0) return body;
  const esc = o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  lines[i] = lines[i].replace(new RegExp(`(^|[\\s,])${esc}(?=[\\s,，、:]|$)`, 'u'), `$1${n}`);
  return lines.join('\n');
}

// Every address in a To or Cc header ("Anna <a@x.com>, b@y.com").
export const addressesIn = (h: string | null | undefined) => [...String(h || '').matchAll(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g)].map((m) => m[0].toLowerCase());

export type CcWhy = 'thread' | 'before' | 'subject' | 'agent' | 'person';
export type CcPick = { email: string; name: string | null; why: CcWhy; team: boolean };

// Who to copy, in order of reason: on the message we answer, copied on our last email to them about the same PO or
// style, handles this subject there. Only contacts of the recipient company and our own colleagues; never the To,
// never the mailbox it goes out from. Plain code: the agent may override, a person decides before approval.
export function rankCc(o: {
  thread: string[]; before: string[]; subject: string[];
  party: { email: string; name: string | null }[]; team: { email: string; name: string | null }[];
  to: string | null; from: string | null; max?: number;
}): CcPick[] {
  const party = new Map(o.party.map((p) => [p.email.toLowerCase(), p.name]));
  const team = new Map(o.team.map((p) => [p.email.toLowerCase(), p.name]));
  const skip = new Set([o.to, o.from].filter(Boolean).map((x) => String(x).toLowerCase()));
  const out: CcPick[] = [], seen = new Set<string>();
  const add = (list: string[], why: CcWhy) => {
    for (const raw of list) {
      const e = raw.toLowerCase();
      if (seen.has(e) || skip.has(e) || (!party.has(e) && !team.has(e))) continue;
      seen.add(e); out.push({ email: e, name: party.get(e) ?? team.get(e) ?? null, why, team: !party.has(e) });
    }
  };
  add(o.thread, 'thread'); add(o.before, 'before'); add(o.subject, 'subject');
  return out.slice(0, o.max ?? 6);
}
