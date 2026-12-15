// The highlighted label on a waiting draft that says whose decision it is (founder, 15 Dec 2026).
import { waitingFor, onBehalf, type DraftScopeRow, type Member } from '@/lib/draft-scope';

export type WaitingLabels = { forYou: string; forYouAnd: string; waitingFor: string; managers: string; colleague: string };

export function WaitingPill({ d, members, me, labels }: { d: DraftScopeRow & { status?: string | null; waiting_layer?: string | null }; members: Member[]; me: string; labels: WaitingLabels }) {
  const w = waitingFor(d, members);
  if (w.kind === 'managers') return <span className="pill who">{labels.managers}</span>;
  if (w.ids.includes(me) && w.ids.length === 1) return <span className="pill who">{labels.forYou}</span>;
  const nameOf = new Map(members.map((m) => [m.user_id, m.display_name]));
  const names = w.ids.map((id) => (id === me ? null : nameOf.get(id))).filter(Boolean) as string[];
  const shown = names.length ? names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '') : labels.colleague;
  // a draft in several people's view: say so to each of them, never name only the others
  if (w.ids.includes(me)) return <span className="pill who">{labels.forYouAnd.replace('{name}', shown)}</span>;
  return <span className="pill who">{labels.waitingFor.replace('{name}', shown)}</span>;
}

// when an owner or manager decides a draft that waits for someone else, the reason is asked for in the same form
export function BehalfNote({ d, members, me, label }: { d: DraftScopeRow & { status?: string | null; waiting_layer?: string | null }; members: Member[]; me: string; label: string }) {
  const ids = onBehalf(d, members, me);
  if (!ids.length) return null;
  const names = ids.map((id) => members.find((m) => m.user_id === id)?.display_name).filter(Boolean).slice(0, 2).join(', ');
  return <input name="note" required className="input sm" placeholder={label.replace('{name}', names || '…')} style={{ flex: '1 1 260px', maxWidth: 420, borderColor: 'var(--highlight)' }} />;
}
