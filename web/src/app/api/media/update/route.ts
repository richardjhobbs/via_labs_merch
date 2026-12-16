// Serves an image of an update (merch-media at updates/<announcement id>/<file>) without sign-in, because updates are
// read in email, where no session exists. Only VIA Labs writes these files (the console's Updates page), they show
// the product, never a company's data, and the file names are random. Anything else in the bucket stays behind
// /api/media and its membership check.
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { MEDIA_BUCKET } from '@/lib/media';

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('p') || '';
  const [root, id, file] = path.split('/');
  if (root !== 'updates' || !/^[0-9a-f-]{36}$/.test(id || '') || !/^[a-z0-9]{8,}\.(png|jpg|webp)$/.test(file || '') || path.split('/').length !== 3) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const sb = supabaseAdmin();
  const { data: a } = await sb.from('announcements').select('id').eq('id', id).maybeSingle();
  if (!a) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const { data, error } = await sb.storage.from(MEDIA_BUCKET).download(path);
  if (error || !data) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return new NextResponse(data.stream(), { headers: { 'content-type': data.type || 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}
