// Layered agents, phase 5: what the agents learn and what they may spend. Pure functions, tested in
// learning-rules.test.ts.
// - Only lessons a person confirmed reach an agent; proposed, rejected and retired ones never do.
// - Scopes (migration 0042): company lessons go to every run of that company; a customer's lessons only to a run
//   about that customer, and never to a person who does not handle that customer.
// - Past a company's daily spending cap, the work nobody is waiting on stops (the hourly sweep, the morning
//   brief, capacity decisions, the compliance pass, first briefs); chat and replies to incoming messages go on.

export type Lesson = { id: string; scope: 'company' | 'customer' | 'desk'; scope_id: string | null; text: string; status: string; created_at: string };

// What goes into every run of a company's agent: company lessons only. A customer's lessons never sit in the
// shared prompt; they reach a run only when it is about that customer (rulesForCustomer).
export function lessonsForPrompt(lessons: Lesson[], max = 40) {
  const ok = lessons.filter((l) => l.status === 'confirmed' && l.scope === 'company').sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, max);
  return ok.map((l) => `- ${clean(l.text)}`).join('\n');
}

// The confirmed lessons for one customer, for a run that is about that customer. `allowed` is the list of
// customers the person handles (null = all): a customer outside it returns nothing.
export function rulesForCustomer(lessons: Lesson[], customerId: string | null | undefined, allowed: string[] | null = null, max = 20) {
  if (!customerId || (allowed && !allowed.includes(customerId))) return [];
  return lessons.filter((l) => l.status === 'confirmed' && l.scope === 'customer' && l.scope_id === customerId).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, max).map((l) => clean(l.text));
}

const clean = (t: string) => t.replace(/\s+/g, ' ').trim().slice(0, 300);

// A lesson a person states in chat is only ever a proposal. Kept out: anything that reads as a price, a bank
// or card number, or an email address (the proposal prompt says the same; this is the check in code).
export function lessonTextOk(text: string) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 12 || t.length > 400) return false;
  if (/\d{8,}/.test(t.replace(/[\s-]/g, ''))) return false;                       // account, card and phone numbers
  if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(t)) return false;                          // email addresses
  if (/(?:[$€£¥]|\b(?:usd|eur|gbp|hkd|sgd|cny|rmb|vnd|bdt)\b)\s*\d|\d\s*(?:[$€£¥]|\b(?:usd|eur|gbp|hkd|sgd|cny|rmb|vnd|bdt)\b)/i.test(t)) return false; // prices
  if (/\b(iban|swift|bic|account number|a\/c)\b/i.test(t)) return false;
  return true;
}

export type Work = 'chat' | 'inbound' | 'event_brief' | 'sweep' | 'morning' | 'conflicts' | 'compliance' | 'first_briefs';
const ESSENTIAL: Work[] = ['chat', 'inbound', 'event_brief'];

export function capAllows(work: Work, spentToday: number, cap: number | null | undefined) {
  if (!cap || cap <= 0) return true;
  if (ESSENTIAL.includes(work)) return true;
  return spentToday < cap;
}
