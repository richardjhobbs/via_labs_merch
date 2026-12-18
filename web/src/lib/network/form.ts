// Reads the profile form (app/app/[tenant]/network) into a draft. Pure, so the test can run it without a request.
// Unknown codes are dropped here; the shared schema checks the rest when the person publishes.
import {
  CATEGORIES, PROCESSES, MATERIALS, SEGMENTS, PRICE_TIERS, CAPACITY_BANDS, HEADCOUNT_BANDS, INCOTERMS, CERTIFICATIONS, MAKER_TYPES,
} from './maker-profile';
import type { Draft } from './profile-db';

export const FACILITY_SLOTS = 5;
type FormLike = { get(k: string): FormDataEntryValue | null; getAll(k: string): FormDataEntryValue[] };

const str = (f: FormLike, k: string, max: number) => { const v = String(f.get(k) ?? '').trim().slice(0, max); return v || undefined; };
const int = (f: FormLike, k: string) => { const v = String(f.get(k) ?? '').replace(/[,\s]/g, ''); if (!/^\d{1,9}$/.test(v)) return undefined; const n = Number(v); return n > 0 ? n : undefined; };
const pick = <T extends string>(f: FormLike, k: string, allowed: readonly T[]) => { const v = String(f.get(k) ?? ''); return (allowed as readonly string[]).includes(v) ? (v as T) : undefined; };
const many = <T extends string>(f: FormLike, k: string, allowed: readonly T[]) => [...new Set(f.getAll(k).map(String).filter((v): v is T => (allowed as readonly string[]).includes(v)))];
const httpsUrl = (v?: string) => { if (!v) return undefined; const u = /^https?:\/\//i.test(v) ? v : `https://${v}`; return u.replace(/^http:\/\//i, 'https://'); };

export function parseDraft(f: FormLike): Draft {
  const facilities = Array.from({ length: FACILITY_SLOTS }, (_, i) => ({
    name: str(f, `fac_name_${i}`, 120), country: str(f, `fac_country_${i}`, 2)?.toUpperCase(), city: str(f, `fac_city_${i}`, 80),
    os_id: str(f, `fac_os_${i}`, 20)?.toUpperCase().replace(/\s/g, ''),
  })).filter((x) => x.name && x.country).map((x) => ({ name: x.name!, country: x.country!, ...(x.city ? { city: x.city } : {}), ...(x.os_id ? { os_id: x.os_id } : {}) }));

  const certifications = many(f, 'cert', CERTIFICATIONS).map((code) => {
    const until = str(f, `cert_until_${code}`, 10);
    return { code, ...(until && /^\d{4}-\d{2}-\d{2}$/.test(until) ? { valid_until: until } : {}), source: f.get(`cert_src_${code}`) === 'esg' ? 'esg' as const : 'stated' as const };
  });

  const founded = int(f, 'founded_year');
  return {
    name: str(f, 'name', 120) || '',
    trading_name: str(f, 'trading_name', 120),
    type: pick(f, 'type', MAKER_TYPES),
    about: str(f, 'about', 800) || '',
    website: httpsUrl(str(f, 'website', 200)),
    founded_year: founded && founded >= 1850 && founded <= 2100 ? founded : undefined,
    headcount: pick(f, 'headcount', HEADCOUNT_BANDS),
    languages: [...new Set(f.getAll('lang').map(String).filter((v) => /^[a-z]{2}$/.test(v)))],
    facilities,
    categories: many(f, 'cat', CATEGORIES),
    processes: many(f, 'proc', PROCESSES),
    materials: many(f, 'mat', MATERIALS),
    segments: many(f, 'seg', SEGMENTS),
    price_tier: pick(f, 'price_tier', PRICE_TIERS),
    moq_per_style: int(f, 'moq_style'),
    moq_per_colour: int(f, 'moq_colour'),
    capacity: pick(f, 'capacity', CAPACITY_BANDS),
    dev_lead_days: int(f, 'dev_days'),
    bulk_lead_days: int(f, 'bulk_days'),
    incoterms: many(f, 'inco', INCOTERMS),
    ports: [...new Set(String(f.get('ports') ?? '').split(/[,;\n]/).map((s) => s.trim().slice(0, 60)).filter((s) => s.length >= 2))].slice(0, 10),
    certifications,
    markets: [...new Set(f.getAll('market').map((v) => String(v).toUpperCase()).filter((v) => /^[A-Z]{2}$/.test(v)))],
    wants: { categories: many(f, 'want_cat', CATEGORIES), min_order_usd: int(f, 'want_min'), note: str(f, 'want_note', 400) },
  };
}

/** Drops undefined keys so the stored draft and the published profile stay tidy JSON. */
export function clean<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
