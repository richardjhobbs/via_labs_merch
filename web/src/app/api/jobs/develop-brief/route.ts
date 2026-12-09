// Develops a brief into a proposed tech pack (lib/develop-job.ts; add-on brief_tech_pack). Called by the database
// trigger merch.records_assess_notify through pg_net when the reading of a brief finishes, with the shared secret.
import { NextResponse, after, type NextRequest } from 'next/server';
import { developBriefJob } from '@/lib/develop-job';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!process.env.JOBS_SECRET || req.headers.get('x-merch-jobs') !== process.env.JOBS_SECRET) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { record_id } = (await req.json().catch(() => ({}))) as { record_id?: string };
  if (!record_id || !/^[0-9a-f-]{36}$/i.test(record_id)) return NextResponse.json({ error: 'record_id' }, { status: 400 });
  after(() => developBriefJob(record_id));
  return NextResponse.json({ ok: true, record_id, queued: true }, { status: 202 });
}
