// Reads a customer's reply against the open points of their styles and proposes answers a person confirms
// (lib/answers-job.ts). Called by the database trigger merch.messages_answers_notify through pg_net, with the same shared secret as the minute tick.
import { NextResponse, after, type NextRequest } from 'next/server';
import { answerFindingsJob } from '@/lib/answers-job';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!process.env.JOBS_SECRET || req.headers.get('x-merch-jobs') !== process.env.JOBS_SECRET) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const { message_id } = (await req.json().catch(() => ({}))) as { message_id?: string };
  if (!message_id || !/^[0-9a-f-]{36}$/i.test(message_id)) return NextResponse.json({ error: 'message_id' }, { status: 400 });
  // answer at once (pg_net waits 5 s at most) and read after the response has gone out
  after(() => answerFindingsJob(message_id));
  return NextResponse.json({ ok: true, message_id, queued: true }, { status: 202 });
}
