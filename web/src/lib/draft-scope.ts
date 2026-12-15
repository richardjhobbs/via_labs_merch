// Who sees a draft waiting for approval (founder, 15 Dec 2026: a merchandiser sees only what is theirs).
// Owners and managers see every draft. Everyone else sees a draft routed to them, and a draft routed to nobody
// that is about one of their customers (their customer scope, none set = all) on a subject their role works on.
// A draft routed to someone else (another merchandiser's desk, or escalated to a manager) is not theirs.
// The same rule counts the Approval queue tab in SQL: merch.sees_draft (migration 0063); keep the two in step.
import type { Role } from '@/lib/tenant';

// The subjects a role works on; a role not listed works on every subject.
export const ROLE_STREAMS: Partial<Record<Role, readonly string[]>> = {
  compliance: ['Compliance and CSR', 'Testing'],
  qc: ['QC', 'Approvals', 'Sample comments and approvals', 'Lab dips and strike-offs', 'Testing'],
  logistics: ['Logistics', 'Invoices and shipping documents'],
};

export type DraftScopeRow = { assignee_user_id?: string | null; stream?: string | null; party_id?: string | null; orders?: unknown; styles?: unknown };
export type Viewer = { role: Role; userId: string; scope: string[] | null };

export function seesDraft(d: DraftScopeRow, v: Viewer): boolean {
  if (v.role === 'owner' || v.role === 'manager') return true;
  if (d.assignee_user_id) return d.assignee_user_id === v.userId;
  const cust = (x: unknown) => (x as { customer_id?: string | null } | null)?.customer_id || '';
  if (v.scope && !((d.party_id && v.scope.includes(d.party_id)) || v.scope.includes(cust(d.orders)) || v.scope.includes(cust(d.styles)))) return false;
  const rs = ROLE_STREAMS[v.role];
  return !rs || rs.includes(d.stream || '');
}

// Who a waiting draft is waiting for, as owners and managers see it (founder, 15 Dec 2026: "made quite clear which
// merchandiser that draft is waiting for"): the person it is routed to, else owners and managers when it was sent up,
// else the members whose view it sits in. Names come from the member rows the reader may see.
export type Member = { user_id: string; display_name: string | null; role: Role; scopes?: { parties?: string[] } | null };
export type WaitingFor = { kind: 'person'; ids: string[] } | { kind: 'managers' };
export function waitingFor(d: DraftScopeRow & { status?: string | null; waiting_layer?: string | null }, members: Member[]): WaitingFor {
  if (d.assignee_user_id) return { kind: 'person', ids: [d.assignee_user_id] };
  if (d.status === 'escalated' || d.waiting_layer === 'manager') return { kind: 'managers' };
  const ids = members.filter((m) => !['owner', 'manager', 'viewer', 'partner'].includes(m.role))
    .filter((m) => seesDraft(d, { role: m.role, userId: m.user_id, scope: m.scopes?.parties?.length ? m.scopes.parties : null }))
    .map((m) => m.user_id);
  return ids.length ? { kind: 'person', ids } : { kind: 'managers' };
}

// the people a decision is made for when someone else makes it: those it waits for, unless the decider is one of them
export function onBehalf(d: Parameters<typeof waitingFor>[0], members: Member[], decider: string): string[] {
  const w = waitingFor(d, members);
  return w.kind === 'person' && !w.ids.includes(decider) ? w.ids : [];
}
