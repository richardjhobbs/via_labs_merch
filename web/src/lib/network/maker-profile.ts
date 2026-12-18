// The public profile a Merch company publishes to the VIA network (docs/public-agent.md, Stage A).
// SHARED FILE: an identical copy lives in via-app at lib/app/makers/maker-profile.ts (and this one in Merch at web/src/lib/network/maker-profile.ts). Change both in the same
// pair of commits and bump PROFILE_FORMAT_VERSION when the shape changes; via-app refuses a code it does not know.
// Only what an owner or manager approved crosses: never orders, styles, prices, customers, parties or people.
import { z } from 'zod';
import crypto from 'node:crypto';

export const PROFILE_FORMAT = 'via.merch.maker_profile';
export const PROFILE_FORMAT_VERSION = 1;
// A profile not confirmed for this many days drops out of network search (it stays on its page, marked as such).
export const STALE_DAYS = 90;

export const MAKER_TYPES = ['factory', 'trading_company', 'buying_office'] as const;

export const CATEGORIES = [
  'tshirts', 'polos', 'knit_tops', 'shirts', 'woven_tops', 'blouses', 'dresses', 'skirts', 'trousers', 'denim', 'shorts',
  'jackets', 'outerwear', 'knitwear', 'sweatshirts', 'activewear', 'swimwear', 'underwear', 'sleepwear', 'kidswear',
  'babywear', 'uniforms', 'accessories', 'bags', 'headwear', 'socks', 'footwear', 'home_textiles',
] as const;

export const PROCESSES = [
  'cut_sew', 'flat_knitting', 'circular_knitting', 'weaving', 'fabric_dyeing', 'garment_dyeing', 'screen_printing',
  'digital_printing', 'sublimation', 'embroidery', 'washing', 'laser_finishing', 'seamless', 'bonding', 'quilting',
  'pattern_making', 'sampling', 'quality_control', 'packing',
] as const;

export const MATERIALS = [
  'cotton', 'organic_cotton', 'recycled_cotton', 'polyester', 'recycled_polyester', 'nylon', 'recycled_nylon', 'wool',
  'cashmere', 'linen', 'silk', 'viscose', 'lyocell', 'modal', 'elastane_blends', 'denim_fabric', 'fleece', 'leather',
  'technical_performance',
] as const;

export const SEGMENTS = ['women', 'men', 'kids', 'baby', 'unisex'] as const;
export const PRICE_TIERS = ['value', 'mid', 'premium', 'luxury'] as const;
export const CAPACITY_BANDS = ['under_10k', '10k_50k', '50k_200k', '200k_1m', 'over_1m'] as const; // pieces a month
export const HEADCOUNT_BANDS = ['under_50', '50_200', '200_1000', '1000_5000', 'over_5000'] as const;
export const INCOTERMS = ['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP'] as const;

export const CERTIFICATIONS = [
  'amfori_bsci', 'smeta', 'wrap', 'sa8000', 'oeko_tex_100', 'gots', 'grs', 'rcs', 'ocs', 'bci', 'higg_fem', 'higg_fslm',
  'bluesign', 'zdhc', 'fair_trade', 'iso_9001', 'iso_14001', 'iso_45001', 'ctpat',
] as const;

// English names, used by via-app's public page and as the source text for Merch's translated labels.
export const CERT_NAMES: Record<(typeof CERTIFICATIONS)[number], string> = {
  amfori_bsci: 'amfori BSCI', smeta: 'SMETA (Sedex)', wrap: 'WRAP', sa8000: 'SA8000', oeko_tex_100: 'OEKO-TEX Standard 100',
  gots: 'GOTS', grs: 'GRS', rcs: 'RCS', ocs: 'OCS', bci: 'Better Cotton', higg_fem: 'Higg FEM', higg_fslm: 'Higg FSLM',
  bluesign: 'bluesign', zdhc: 'ZDHC', fair_trade: 'Fair Trade', iso_9001: 'ISO 9001', iso_14001: 'ISO 14001',
  iso_45001: 'ISO 45001', ctpat: 'CTPAT',
};

// Words that identify a certificate in a free-text ESG requirement title (Merch prefill only).
export const CERT_WORDS: Record<(typeof CERTIFICATIONS)[number], RegExp> = {
  amfori_bsci: /\b(amfori|bsci)\b/i, smeta: /\b(smeta|sedex)\b/i, wrap: /\bwrap\b/i, sa8000: /\bsa\s?8000\b/i,
  oeko_tex_100: /oeko.?tex/i, gots: /\bgots\b/i, grs: /\bgrs\b|global recycled standard/i, rcs: /\brcs\b|recycled claim standard/i,
  ocs: /\bocs\b|organic content standard/i, bci: /\bbci\b|better cotton/i, higg_fem: /higg\s*fem/i, higg_fslm: /higg\s*fslm/i,
  bluesign: /bluesign/i, zdhc: /\bzdhc\b/i, fair_trade: /fair\s?trade/i, iso_9001: /iso\s?9001/i, iso_14001: /iso\s?14001/i,
  iso_45001: /iso\s?45001/i, ctpat: /c-?tpat/i,
};

const iso2 = z.string().regex(/^[A-Z]{2}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max);
const uniq = <T extends z.ZodTypeAny>(item: T, max: number) => z.array(item).max(max);

export const ProfileSchema = z.object({
  format: z.literal(PROFILE_FORMAT),
  format_version: z.literal(PROFILE_FORMAT_VERSION),
  name: text(120).min(2),
  trading_name: text(120).optional(),
  type: z.enum(MAKER_TYPES),
  about: text(800).min(20),
  website: z.string().trim().max(200).regex(/^https:\/\/[^\s]+$/).optional(),
  logo_url: z.string().trim().max(500).regex(/^https:\/\/[^\s]+$/).optional(),
  founded_year: z.number().int().min(1850).max(2100).optional(),
  headcount: z.enum(HEADCOUNT_BANDS).optional(),
  languages: uniq(z.string().regex(/^[a-z]{2}$/), 12),
  facilities: uniq(z.object({ name: text(120).min(2), country: iso2, city: text(80).optional(), os_id: z.string().trim().regex(/^[A-Z]{2}[0-9A-Z]{10,16}$/).optional() }), 20).min(1),
  categories: uniq(z.enum(CATEGORIES), CATEGORIES.length).min(1),
  processes: uniq(z.enum(PROCESSES), PROCESSES.length),
  materials: uniq(z.enum(MATERIALS), MATERIALS.length),
  segments: uniq(z.enum(SEGMENTS), SEGMENTS.length),
  price_tier: z.enum(PRICE_TIERS).optional(),
  moq_per_style: z.number().int().min(1).max(10_000_000).optional(),
  moq_per_colour: z.number().int().min(1).max(10_000_000).optional(),
  capacity: z.enum(CAPACITY_BANDS).optional(),
  dev_lead_days: z.number().int().min(1).max(365).optional(),
  bulk_lead_days: z.number().int().min(1).max(365).optional(),
  incoterms: uniq(z.enum(INCOTERMS), INCOTERMS.length),
  ports: uniq(text(60).min(2), 10),
  certifications: uniq(z.object({ code: z.enum(CERTIFICATIONS), valid_until: date.optional(), source: z.enum(['esg', 'stated']) }), CERTIFICATIONS.length),
  markets: uniq(iso2, 60),
  wants: z.object({
    categories: uniq(z.enum(CATEGORIES), CATEGORIES.length),
    min_order_usd: z.number().int().min(0).max(100_000_000).optional(),
    note: text(400).optional(),
  }),
  confirmed_at: z.string().max(40),
});
export type MakerProfile = z.infer<typeof ProfileSchema>;

/** Drops duplicates in every list so the stored profile is canonical. */
export function canonical(p: MakerProfile): MakerProfile {
  const u = <T>(a: T[]) => [...new Set(a)];
  const certs = new Map(p.certifications.map((c) => [c.code, c]));
  return {
    ...p, languages: u(p.languages), categories: u(p.categories), processes: u(p.processes), materials: u(p.materials),
    segments: u(p.segments), incoterms: u(p.incoterms), ports: u(p.ports), markets: u(p.markets), certifications: [...certs.values()],
    wants: { ...p.wants, categories: u(p.wants.categories) },
  };
}

// ---- Signed requests from Merch to the network (MERCH_NETWORK_SECRET on both Vercel projects) ----

export const SIG_VERSION = 'via-merch-net-v1';
export const MAX_SKEW_SEC = 300;

export function canonicalString(path: string, body: string, ts: string) {
  const hash = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
  return [SIG_VERSION, 'POST', path, hash, ts].join('\n');
}

export function sign(secret: string, path: string, body: string, ts: string) {
  return crypto.createHmac('sha256', secret).update(canonicalString(path, body, ts), 'utf8').digest('hex');
}

export function verify(secret: string, path: string, body: string, ts: string | null, sig: string | null, nowSec: number): boolean {
  if (!secret || !ts || !sig || !/^\d{9,11}$/.test(ts) || !/^[0-9a-f]{64}$/.test(sig)) return false;
  if (Math.abs(nowSec - Number(ts)) > MAX_SKEW_SEC) return false;
  const a = Buffer.from(sign(secret, path, body, ts), 'hex'), b = Buffer.from(sig, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const PUBLISH_PATH = '/api/via/makers/publish';
export const WITHDRAW_PATH = '/api/via/makers/withdraw';
export const ACCOUNT_PATH = '/api/via/makers/account';

// What the network answers to a publish or withdraw.
export type PublishResult = {
  ok: boolean;
  status?: 'listed' | 'review' | 'withdrawn' | 'blocked';
  slug?: string;
  url?: string;
  agent_id?: string | null;
  error?: string;
  issues?: string[];
};
