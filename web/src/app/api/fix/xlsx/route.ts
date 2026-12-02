// GET /api/fix/xlsx?t=<result token>: the visitor's WIP in their own column order with the flags added.
import { buildXlsx } from '@/lib/fixer/xlsx';
import { getRun } from '@/lib/fixer/store';
import { verify } from '@/lib/fixer/token';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const id = verify('r', new URL(req.url).searchParams.get('t') || '');
  const run = id ? await getRun(id) : null;
  if (!run?.result) return new Response('This result has expired.', { status: 404 });
  const buf = await buildXlsx(run.result);
  const name = `WIP-check-${run.result.today}.xlsx`;
  return new Response(new Uint8Array(buf), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'private, no-store' } });
}
