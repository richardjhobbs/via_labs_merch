// Drafts the reply to a message whose files have been read and assessed (lib/draft-record-job.ts). Called by the
// database trigger merch.records_draft_notify through pg_net, with the same shared secret as the minute tick.
import { NextResponse, after, type NextRequest } from 'next/server';
import { draftRecordJob } from '@/lib/draft-record-job';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!process.env.JOBS_SECRET || req.headers.get('x-merch-jobs') !== process.env.JOBS_SECRET) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { record_id } = (await req.json().catch(() => ({}))) as { record_id?: string };
  if (!record_id || !/^[0-9a-f-]{36}$/i.test(record_id)) return NextResponse.json({ error: 'record_id' }, { status: 400 });
  // answer at once (pg_net waits 5 s at most) and draft after the response has gone out
  after(() => draftRecordJob(record_id));
  return NextResponse.json({ ok: true, record_id, queued: true }, { status: 202 });
}
