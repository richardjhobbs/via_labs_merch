// The plain rules of the forwarding route (no database, no network), kept apart so they can be tested.

// Resend gives a received email's headers as an object or as a list of name and value.
export type Headers = Record<string, unknown> | { name?: string; value?: string }[] | null | undefined;
export function headerOf(h: Headers, name: string) {
  const n = name.toLowerCase();
  if (Array.isArray(h)) return String(h.find((x) => String(x?.name || '').toLowerCase() === n)?.value || '');
  for (const [k, v] of Object.entries(h || {})) if (k.toLowerCase() === n) return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
  return '';
}

// When a person adds a forwarding address in Gmail, Google mails that address a confirmation code. The code and
// the mailbox that asked are read here; the handler shows the code only to the member whose mailbox it is.
export const GMAIL_CONFIRM_FROM = 'forwarding-noreply@google.com';
export function gmailConfirm(from: string, subject: string, text: string) {
  if (from.trim().toLowerCase() !== GMAIL_CONFIRM_FROM) return null;
  const code = subject.match(/\(#\s*(\d{6,12})\s*\)/)?.[1] || text.match(/confirmation code:?\s*(\d{6,12})/i)?.[1];
  const account = (subject.match(/from\s+([^\s<>]+@[^\s<>]+)\s*$/i)?.[1] || text.match(/([^\s<>]+@[^\s<>]+)\s+has requested to automatically forward/i)?.[1] || '').toLowerCase();
  return code && account ? { code, account } : null;
}

// The text a person pastes into Gmail's filter (or reads off for an Outlook rule): mail from the company's
// customers and suppliers. Gmail limits a filter's length, so a long list becomes several filters.
export function filterChunks(terms: string[], max = 1400) {
  const out: string[] = [];
  let cur: string[] = [];
  const len = (l: string[]) => `from:(${l.join(' OR ')})`.length;
  for (const t of [...new Set(terms.map((x) => x.trim().toLowerCase()).filter(Boolean))].sort()) {
    if (cur.length && len([...cur, t]) > max) { out.push(`from:(${cur.join(' OR ')})`); cur = []; }
    cur.push(t);
  }
  if (cur.length) out.push(`from:(${cur.join(' OR ')})`);
  return out;
}
