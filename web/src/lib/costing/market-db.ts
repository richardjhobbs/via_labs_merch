// Reads of merch.market_refs and merch.cost_counters (migration 0058). market_refs is the one table without a
// company that an agent run may read: public or licensed figures VIA Labs entered, each dated and sourced. It has
// no member policy, so it is read here under the service role, and callers check the person's role first. This
// file reads no company table for it and nothing here writes to it: only the console does (app/admin/market).
import { supabaseAdmin } from '@/lib/supabase/server';
import { seriesOf, type MarketRow, type Series } from './market';

type Client = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const COLS = 'id, series, kind, name, region, unit, currency, value, note, match, as_of, source, source_url, licence, status';
const row = (r: Record<string, unknown>): MarketRow => ({ ...(r as MarketRow), value: r.value == null ? null : Number(r.value), match: (r.match as string[]) || [] });

/** Published references as series, newest figure first. The same for every company. */
export async function marketSeries(): Promise<Series[]> {
  const { data } = await supabaseAdmin().from('market_refs').select(COLS).eq('status', 'published').order('as_of', { ascending: false }).limit(2000);
  return seriesOf(((data || []) as Record<string, unknown>[]).map(row));
}

/** Every row, for the console. */
export async function marketAll(): Promise<MarketRow[]> {
  const { data } = await supabaseAdmin().from('market_refs').select(`${COLS}, created_by_email, published_by_email, published_at`).order('as_of', { ascending: false }).limit(2000);
  return ((data || []) as Record<string, unknown>[]).map(row);
}

export type Counter = { id: string; party_id: string | null; sheet_id: string | null; currency: string; quoted: number | null; counter: number; walk_away: number; reply_by: string | null; created_by_name: string | null; created_at: string; draft_id: string | null };
/** The newest counter to each factory on a style, by party. Read with the person's own client: RLS decides. */
export async function latestCounters(sb: Client, tenantId: string, styleId: string): Promise<Map<string, Counter>> {
  const { data } = await sb.from('cost_counters').select('id, party_id, sheet_id, currency, quoted, counter, walk_away, reply_by, created_by_name, created_at, draft_id').eq('tenant_id', tenantId).eq('style_id', styleId).not('party_id', 'is', null).order('created_at', { ascending: false });
  const out = new Map<string, Counter>();
  for (const r of (data || []) as Counter[]) if (r.party_id && !out.has(r.party_id)) out.set(r.party_id, { ...r, quoted: r.quoted == null ? null : Number(r.quoted), counter: Number(r.counter), walk_away: Number(r.walk_away) });
  return out;
}
