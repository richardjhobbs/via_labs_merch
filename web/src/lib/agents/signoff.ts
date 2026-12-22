// Who signs a message (founder, 10 Dec 2026): the person it goes out for, never the agent. The agent is told to
// leave the name out; this sets the last lines in code so the rule does not rest on the model. Pure.
//   signer   the person who asked for the draft, or whose mailbox the message being answered came in on
//   company  the company the message is from
import { calledBy } from '../contact-route';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const same = (a: string, b: string) => a.trim().replace(/[\s,.]+$/, '').toLowerCase() === b.trim().toLowerCase();

export function signOff(body: string, who: { agent: string; signer: string | null; company: string }): string {
  const lines = body.replace(/\s+$/, '').split('\n');
  const agent = who.agent.trim(), named = agent ? new RegExp(`^\\W*${esc(agent)}\\b`, 'i') : null;
  // the last lines of a message: drop the agent's name, anything that calls the sender an agent or assistant,
  // and a name or company already there, so the right two lines are written once
  let looked = 0;
  for (let i = lines.length - 1; i >= 0 && looked < 4; i--) {
    const l = lines[i].trim();
    if (!l) { if (looked) continue; lines.splice(i, 1); continue; }
    looked++;
    if (l.length > 80) break;
    const agentLine = (named && named.test(l)) || /\b(merchandising agent|ai agent|ai assistant|virtual assistant)\b/i.test(l);
    if (agentLine || same(l, who.company) || (who.signer && same(l, who.signer))) { lines.splice(i, 1); looked--; }
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const last = (lines[lines.length - 1] || '').trim();
  // a closing line ("Best regards,") takes the name straight under it
  const closing = last.length > 0 && last.length <= 40 && /[,，、]$/.test(last);
  const sig = [who.signer, who.company].filter(Boolean).join('\n');
  return sig ? `${lines.join('\n')}${closing ? '\n' : '\n\n'}${sig}` : lines.join('\n');
}

// Who a message is addressed to: the contact's first name (with their title when the name is saved with one) goes into the greeting line ("Hello," becomes
// "Hello Anna,"). Only a short opening line that ends in a comma is touched; a message with no such line, or one
// that already names the contact, is left as written.
export function greet(body: string, contactName: string | null | undefined): string {
  const { title, first, called } = calledBy(contactName);
  if (!first || /[@\d]/.test(first)) return body;
  const lines = body.split('\n');
  const i = lines.findIndex((l) => l.trim());
  if (i < 0) return body;
  const l = lines[i].trim();
  const m = l.match(/^(.{1,24}?)\s*([,，、])$/u);
  if (!m || /\d/.test(l) || m[1].trim().split(/\s+/).length > 3 || l.toLowerCase().includes(first.toLowerCase())) return body;
  // a title already written ("Hello Mr.,") is replaced by the full name, not doubled
  const words = m[1].trim().split(/\s+/);
  if (title && words.length > 1 && words[words.length - 1].replace(/\.$/, '').toLowerCase() === title.replace(/\.$/, '').toLowerCase()) words.pop();
  lines[i] = `${words.join(' ')} ${called}${m[2]}`;
  return lines.join('\n');
}
