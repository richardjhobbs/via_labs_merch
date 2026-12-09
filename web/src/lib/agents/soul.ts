// The company part of an agent's soul (migration 0042). Pure, so the workspace action, the console action and
// the tests share it.
// Scopes of what an agent is told:
//   platform  the rules written in run.ts, order-agent.ts and manager.ts: the same for every company, changed
//             only by VIA Labs through a reviewed commit. There is no platform memory.
//   company   agents.soul (this file), company lessons, company library documents
//   customer  lessons and library documents for one customer of the company, used only in work for that customer
// The soul is added after the platform rules and cannot override them, the gates or the caps.
export const SOUL_MAX = 2000;
export const cleanSoul = (v: unknown) => String(v ?? '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, SOUL_MAX);

// Naming (founder, 9 Dec 2026): each company has ONE named agent, the one people talk to. Its owner chooses the
// name and no two companies share one ("Mira" stays with Meridian Sourcing). Desk and order agents are its
// layers, not separate personalities: a desk is named for what it covers ("Northline desk") and an order agent
// for its PO, so nobody mistakes a layer for a second assistant.
export const NAME_MIN = 2, NAME_MAX = 24;
const RESERVED = ['via', 'via labs', 'via merch', 'merch', 'support', 'admin', 'system', 'claude', 'anthropic', 'agent', 'assistant'];
export function cleanAgentName(v: unknown): string | null {
  const raw = String(v ?? '').normalize('NFC').trim();
  if (/[\r\n\t]/.test(raw)) return null;   // one line: a name is a name, not text
  const n = raw.replace(/\s+/g, ' ');
  if (n.length < NAME_MIN || n.length > NAME_MAX) return null;
  if (!/^[\p{L}\p{M}][\p{L}\p{M}\p{N} .'’-]*$/u.test(n)) return null;
  if (RESERVED.includes(n.toLowerCase())) return null;
  return n;
}
export const sameName = (a: string | null | undefined, b: string | null | undefined) => (a || '').normalize('NFC').trim().toLowerCase() === (b || '').normalize('NFC').trim().toLowerCase();
