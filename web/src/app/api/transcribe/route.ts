// Voice input for the Ask box: the browser records, this turns the audio into text (lib/llm.ts transcribe).
// Members only (requireTenant keeps partners out); the audio is passed through and never stored.
import { NextResponse } from 'next/server';
import { requireTenant } from '@/lib/tenant';
import { transcribe, recordUsage } from '@/lib/llm';

export const runtime = 'nodejs';
export const maxDuration = 30;
const MAX_BYTES = 4_000_000;

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const slug = String(form?.get('slug') || '');
  const audio = form?.get('audio');
  const lang = String(form?.get('lang') || '').slice(0, 8);
  if (!slug || !(audio instanceof Blob) || !audio.size) return NextResponse.json({ error: 'no audio' }, { status: 400 });
  if (audio.size > MAX_BYTES) return NextResponse.json({ error: 'too long' }, { status: 413 });
  const { tenant } = await requireTenant(slug);
  try {
    const r = await transcribe(new Uint8Array(await audio.arrayBuffer()), audio.type || 'audio/webm', lang);
    await recordUsage(tenant.id, { cost: r.usage.cost }).catch(() => {});
    return NextResponse.json({ text: r.text });
  } catch (e) {
    console.error('[transcribe]', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'failed' }, { status: 502 });
  }
}
