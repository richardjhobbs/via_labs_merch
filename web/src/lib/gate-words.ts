// A ledger row's gate as words a person reads: the stored code (AUTO, L1, PERSON, APPROVED 08:10 · name) is kept in
// the ledger as written and only shown through this. An unknown code is shown as it is.
const CODES = ['Logged', 'AUTO', 'L1', 'L2', 'PERSON', 'ADMIN', 'APPROVED', 'SENT', 'SETUP', 'CONFIRMED', 'REJECTED', 'HANDOVER', 'DECIDED'] as const;
export type GateCode = (typeof CODES)[number];
export function gateParts(gate: string | null | undefined): { code: GateCode | null; rest: string } {
  const g = (gate || '').trim();
  const m = /^(\S+)\s*(.*)$/.exec(g);
  if (!m) return { code: null, rest: g };
  const code = CODES.find((c) => c === m[1]) || null;
  return code ? { code, rest: m[2].replace(/^·\s*/, '') } : { code: null, rest: g };
}
