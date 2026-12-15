'use server';
// The person opened a tab: its flag clears (merch.nav_seen, migration 0047). Own row only, under RLS.
import { supabaseServer } from '@/lib/supabase/server';

const SECTIONS = new Set(['day', 'queue', 'threads', 'orders', 'styles', 'samples', 'materials', 'parties', 'ledger', 'esg', 'agents', 'connections', 'settings', 'documents']);

export async function markSeen(tenantId: string, section: string) {
  if (!SECTIONS.has(section) || !/^[0-9a-f-]{36}$/i.test(tenantId)) return;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return;
  await sb.from('nav_seen').upsert({ tenant_id: tenantId, user_id: user.id, section, seen_at: new Date().toISOString() });
}
