// Assesses one tech pack reading (lib/assess-job.ts). Called by the database trigger merch.records_assess_notify
// through pg_net when a reading finishes, with the same shared secret as the minute tick.
import { NextResponse, after, type NextRequest } from 'next/server';
import { assessRecordJob } from '@/lib/assess-job';

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!process.env.JOBS_SECRET || req.headers.get('x-merch-jobs') !== process.env.JOBS_SECRET) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { record_id } = (await req.json().catch(() => ({}))) as { record_id?: string };
  if (!record_id || !/^[0-9a-f-]{36}$/i.test(record_id)) return NextResponse.json({ error: 'record_id' }, { status: 400 });
  // answer at once (pg_net waits 5 s at most) and assess after the response has gone out
  after(() => assessRecordJob(record_id));
  return NextResponse.json({ ok: true, record_id, queued: true }, { status: 202 });
}
