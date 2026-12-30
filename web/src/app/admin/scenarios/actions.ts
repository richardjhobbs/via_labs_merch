'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';

// Queue one run of every scenario; the minute job starts it (lib/scenarios/run.ts).
export async function runScenarios() {
  await requireAdmin();
  await supabaseAdmin().rpc('q_send', { p_queue: 'merch_agent_runs', p_msg: { type: 'scenarios' } });
  revalidatePath('/admin/scenarios');
}
