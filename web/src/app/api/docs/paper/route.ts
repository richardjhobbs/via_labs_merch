// Opens one paper uploaded onto an export document (certificate of origin, bill of lading and the like). The
// bucket is private: RLS shows the row to members of the company, a person who handles some customers only is
// checked against the document, and the file is served by a one-minute signed link.
import { NextResponse, type NextRequest } from 'next/server';
import { me } from '@/lib/tenant';
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server';
import { signedOpts } from '@/lib/file-open';
import { DEV_BUCKET } from '@/lib/records';
import { docInScope, docsOn, getDoc } from '@/lib/tradedocs/load';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  const m = await me();
  if (!m) return NextResponse.json({ error: 'sign in' }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const sb = await supabaseServer();
  const { data: p } = await sb.from('trade_doc_files').select('tenant_id, doc_id, filename, storage_path').eq('id', id).maybeSingle();
  const membership = p && m.memberships.find((x) => x.tenant_id === p.tenant_id);
  if (!p || (!membership && !m.isAdmin) || membership?.role === 'partner' || !String(p.storage_path).startsWith(`${p.tenant_id}/docs/${p.doc_id}/papers/`)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const d = await getDoc(sb, p.tenant_id, p.doc_id);
  if (!d || !(await docsOn(sb, d.tenant_id)) || (membership && !(await docInScope(sb, membership, d, m.user.id)))) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const { data, error } = await supabaseAdmin().storage.from(DEV_BUCKET).createSignedUrl(p.storage_path, 60, signedOpts(p.filename));
  if (error || !data) return NextResponse.json({ error: error?.message || 'unavailable' }, { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
