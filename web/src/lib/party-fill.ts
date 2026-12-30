// A new customer or supplier as a person gave it to the agent in chat (founder, 10 Dec 2026): the agent has no tool
// that creates a party, so navigate opens the Add form with these values filled in, carried in the URL, and nothing
// is written until the person checks the form and presses Save (addParty, a ledger row as for any typed entry).
import { z } from 'zod';

export const PARTY_KINDS = ['brand', 'retailer', 'store', 'buying_office', 'trading', 'factory', 'mill', 'trim_supplier', 'fibre', 'forwarder', 'carrier', 'lab', 'auditor', 'other', 'bank', 'funder'] as const;

export const PartyFillSchema = z.object({
  name: z.string().max(120).describe('the company name, not the contact person'),
  kind: z.enum(PARTY_KINDS).optional().describe('customer side: brand, retailer, store, buying_office, trading; supplier side: factory, mill, trim_supplier, fibre, forwarder, carrier, lab, auditor, other'),
  country: z.string().optional().describe('ISO two-letter code, e.g. US, VN'),
  city: z.string().max(60).optional(),
  address: z.string().max(200).optional(),
  lang: z.string().max(8).optional().describe('language code the contact writes in, e.g. en, vi, zh'),
  contact_name: z.string().max(80).optional(),
  contact_email: z.string().max(120).optional(),
  contact_phone: z.string().max(30).optional(),
});
export type PartyFill = z.infer<typeof PartyFillSchema>;

const TIER_OF: Record<string, number> = { factory: 1, mill: 2, fibre: 3 };

// Only well-formed values survive; anything doubtful is left for the person to type.
export function cleanFill(f: Partial<PartyFill>): PartyFill {
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
  const out: PartyFill = { name: s(f.name, 120) };
  if (f.kind && (PARTY_KINDS as readonly string[]).includes(f.kind)) out.kind = f.kind;
  const cc = s(f.country, 2).toUpperCase(); if (/^[A-Z]{2}$/.test(cc)) out.country = cc;
  const lang = s(f.lang, 8).toLowerCase(); if (/^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(lang)) out.lang = lang;
  const email = s(f.contact_email, 120); if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) out.contact_email = email;
  for (const [k, n] of [['city', 60], ['address', 200], ['contact_name', 80], ['contact_phone', 30]] as const) { const v = s(f[k], n); if (v) out[k] = v; }
  return out;
}

export const encodeFill = (f: PartyFill) => encodeURIComponent(JSON.stringify(f));
export function decodeFill(raw: string | undefined): (PartyFill & { tier?: number }) | null {
  if (!raw) return null;
  try { const f = cleanFill(JSON.parse(raw)); return f.name ? { ...f, ...(f.kind && TIER_OF[f.kind] ? { tier: TIER_OF[f.kind] } : {}) } : null; } catch { return null; }
}
