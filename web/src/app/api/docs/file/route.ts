// One file of an export document, made on request from the document as it stands (lib/tradedocs/files.ts):
// the invoice or packing list PDF, the Excel workbook, the JSON, or the accounting import. RLS shows the row to
// members of the company only; a person who handles some customers only is checked again here. A document that
// is not approved carries DRAFT; the accounting file exists only once it is approved.
import { NextResponse, type NextRequest } from 'next/server';
import { me } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { docInScope, docsOn, getDoc, listFormats, pickFormat } from '@/lib/tradedocs/load';
import { docFile, FILE_KINDS, type FileKind } from '@/lib/tradedocs/files';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '', as = (req.nextUrl.searchParams.get('as') || 'invoice') as FileKind;
  const m = await me();
  if (!m) return NextResponse.json({ error: 'sign in' }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id) || !FILE_KINDS.includes(as)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const sb = await supabaseServer();
  const { data: row } = await sb.from('trade_docs').select('tenant_id').eq('id', id).maybeSingle();
  const membership = row && m.memberships.find((x) => x.tenant_id === row.tenant_id);
  if (!row || (!membership && !m.isAdmin) || membership?.role === 'partner') return NextResponse.json({ error: 'not found' }, { status: 404 });
  const d = await getDoc(sb, row.tenant_id, id);
  if (!d || !(await docsOn(sb, d.tenant_id)) || (membership && !(await docInScope(sb, membership, d, m.user.id)))) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const [formats, { data: tenant }] = await Promise.all([listFormats(sb, d.tenant_id), sb.from('tenants').select('name').eq('id', d.tenant_id).single()]);
  const f = pickFormat(formats, d.format_id, d.party_id).spec;
  try {
    const file = await docFile(as, d, f, { company: tenant?.name || '', buyer: d.data.buyer.name });
    if (!file) return NextResponse.json({ error: 'not available for this document' }, { status: 404 });
    const inline = file.mime === 'application/pdf';
    return new NextResponse(new Uint8Array(file.data), { headers: { 'content-type': file.mime, 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${file.filename}"`, 'cache-control': 'private, no-store' } });
  } catch (e) {
    console.error('[docs] file failed', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'the file could not be made' }, { status: 500 });
  }
}
