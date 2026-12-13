// Merch Watch feed for Jordan on the Box (lib/watch/feed.ts). Bearer token from /admin/watch; GET only.
import { NextResponse, type NextRequest } from 'next/server';
import { feed, feedAllowed } from '@/lib/watch/feed';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!(await feedAllowed(req.headers.get('authorization')))) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return NextResponse.json(await feed(), { headers: { 'cache-control': 'no-store' } });
}
