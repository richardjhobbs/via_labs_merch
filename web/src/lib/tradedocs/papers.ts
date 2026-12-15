// Other export papers on a document (migration 0057): files issued by someone else that travel with the invoice
// and packing list. Stored as uploaded, never read by a model, never changed. Pure helpers plus the list query.
type Client = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export const PAPER_KINDS = ['co', 'bl', 'awb', 'inspection', 'test', 'insurance', 'fumigation', 'licence', 'declaration', 'customs', 'other'] as const;
export type PaperKind = (typeof PAPER_KINDS)[number];
export const PAPER_MAX = 12, PAPER_BYTES = 4 * 1024 * 1024;
export const PAPER_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.csv,.doc,.docx';
const MIME: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', csv: 'text/csv',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
// the type comes from the file name, never from what the browser claims
export const paperMime = (filename: string): string | null => MIME[(filename.split('.').pop() || '').toLowerCase()] || null;
export const paperKind = (v: unknown): PaperKind => (PAPER_KINDS.includes(v as PaperKind) ? (v as PaperKind) : 'other');
// a storage key in plain characters; the name the person gave stays on the row
export const paperKey = (tenant: string, doc: string, filename: string, salt: string) =>
  `${tenant}/docs/${doc}/papers/${salt}-${filename.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-80) || 'file'}`;

// What the file probably is, from its name, to pre-select the list. A person can change it.
export function guessPaper(filename: string): PaperKind {
  const n = ` ${filename.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  if (/ (co|coo|gsp|form a|form e|eur ?1|c o) /.test(n) || /certificate of origin|cert of origin|origin cert/.test(n)) return 'co';
  if (/ (awb|hawb|mawb) /.test(n) || /air ?way ?bill/.test(n)) return 'awb';
  if (/ (bl|b l|hbl|mbl|obl) /.test(n) || /bill of lading|lading|telex release|sea ?way ?bill/.test(n)) return 'bl';
  if (/fumigat|phytosanitary/.test(n)) return 'fumigation';
  if (/insurance|insured|policy/.test(n)) return 'insurance';
  if (/inspection|final random| fri | qc /.test(n)) return 'inspection';
  if (/test report|lab report| test |testing/.test(n)) return 'test';
  if (/licen[cs]e|permit/.test(n)) return 'licence';
  if (/declaration|beneficiary|undertaking|statement/.test(n)) return 'declaration';
  if (/customs|export entry|shipping bill| edn | sad /.test(n)) return 'customs';
  return 'other';
}

export type Paper = { id: string; kind: PaperKind; filename: string; storage_path: string; mime: string; bytes: number; draft_id: string | null; created_at: string; draft: { seq: number; status: string } | null };
// a paper that is on a message waiting, approved or sent has left with it or is about to: it stays
export const paperFixed = (p: Paper) => !!p.draft && p.draft.status !== 'rejected';

export async function listPapers(sb: Client, tenantId: string, docId: string): Promise<Paper[]> {
  const { data } = await sb.from('trade_doc_files').select('id, kind, filename, storage_path, mime, bytes, draft_id, created_at, draft:drafts(seq, status)').eq('tenant_id', tenantId).eq('doc_id', docId).order('created_at');
  return ((data || []) as unknown as (Omit<Paper, 'kind'> & { kind: string })[]).map((p) => ({ ...p, kind: paperKind(p.kind) }));
}
