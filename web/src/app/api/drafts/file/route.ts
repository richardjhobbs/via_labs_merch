// Opens one file attached to a draft, so the approver sees exactly what will be sent. The bucket is private; the
// file is served by a one-minute signed link after RLS has shown the attachment row to the signed-in person.
import { signedOpts } from '@/lib/file-open';
import { NextResponse, type NextRequest } from 'next/server';
import { me } from '@/lib/tenant';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import { DEV_BUCKET } from '@/lib/records';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  const m = await me();
  if (!m) return NextResponse.json({ error: 'sign in' }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const sb = await supabaseServer();
  const { data: a } = await sb.from('draft_attachments').select('tenant_id, filename, storage_path, record_id').eq('id', id).maybeSingle();
  if (!a) return NextResponse.json({ error: 'not found' }, { status: 404 });
  let path: string | null = a.storage_path && String(a.storage_path).startsWith(`${a.tenant_id}/`) ? a.storage_path : null;
  // a file of the style: only when the person can read the record itself
  if (!path && a.record_id) { const { data: r } = await sb.from('records').select('storage_path').eq('id', a.record_id).maybeSingle(); path = r?.storage_path || null; }
  if (!path) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const { data, error } = await supabaseAdmin().storage.from(DEV_BUCKET).createSignedUrl(path, 60, signedOpts(a.filename));
  if (error || !data) return NextResponse.json({ error: error?.message || 'unavailable' }, { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
