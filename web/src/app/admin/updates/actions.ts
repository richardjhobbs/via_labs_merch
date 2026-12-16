'use server';
// VIA Labs console: write, publish, withdraw and delete the updates shown on the support desk. Publishing is always a
// person's action here; it translates the text into the other interface languages once and stores the result.
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { emailUpdate, composeUpdateEmail } from '@/lib/helpdesk/updates';
import { sendMail } from '@/lib/mail';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/tenant';
import { supabaseAdmin } from '@/lib/supabase/server';
import { hasLlm, translate } from '@/lib/llm';
import { LOCALES } from '@/i18n/locales';
import { parseAudience } from '@/lib/helpdesk/updates-rules';
import { protectImages } from '@/lib/helpdesk/update-format';
import { MEDIA_BUCKET, MEDIA_TYPES } from '@/lib/media';
import { randomUUID } from 'node:crypto';

const back = (q: string) => redirect(`/admin/updates?${q}`);

export async function saveUpdate(form: FormData) {
  const m = await requireAdmin();
  const id = String(form.get('id') || ''), title = String(form.get('title') || '').trim().slice(0, 160), body = String(form.get('body') || '').trim().slice(0, 6000);
  if (!title || !body) back(`error=${encodeURIComponent('Give the update a title and a text.')}`);
  const audience = parseAudience(String(form.get('audience') || 'all'), form.getAll('tenant_ids').map(String));
  if (audience.kind === 'tenants' && !audience.ids.length) back(`error=${encodeURIComponent('Choose at least one company.')}`);
  const sb = supabaseAdmin();
  const pn = Number(String(form.get('proposal') || '').replace(/\D/g, ''));
  const { data: prop } = pn ? await sb.from('change_proposals').select('id').eq('number', pn).maybeSingle() : { data: null };
  const row = { title, body, audience, proposal_id: prop?.id || null };
  // only a draft can be edited: a published update is withdrawn first, so what people read does not change under them
  const { error } = id ? await sb.from('announcements').update(row).eq('id', id).eq('status', 'draft') : await sb.from('announcements').insert({ ...row, created_by_email: m.user.email });
  if (error) back(`error=${encodeURIComponent(error.message)}`);
  revalidatePath('/admin/updates');
  back('saved=1');
}

export async function publishUpdate(form: FormData) {
  const m = await requireAdmin();
  const id = String(form.get('id') || '');
  const sb = supabaseAdmin();
  const { data: a } = await sb.from('announcements').select('id, title, body, status, emailed_at').eq('id', id).maybeSingle();
  if (!a || a.status === 'published') back('saved=1');
  // Title and text go through as one message so the translation keeps them consistent; the first line is the title.
  const translations: Record<string, { title: string; body: string }> = {};
  let cost = 0;
  if (hasLlm() || process.env.DEEPSEEK_API_KEY) {
    await Promise.all(LOCALES.filter((l) => l !== 'en').map(async (l) => {
      try {
        // image lines go through as markers, so their addresses come back unchanged
        const p = protectImages(a!.body);
        const r = await translate(`${a!.title}\n\n${p.text}`, l, 'en');
        const [first, ...rest] = r.text.split(/\n\s*\n/);
        if (first && rest.length) translations[l] = { title: first.trim().slice(0, 160), body: p.restore(rest.join('\n\n').trim()) };
        cost += r.usage.cost;
      } catch { /* that language falls back to English */ }
    }));
  }
  await sb.from('announcements').update({ status: 'published', published_at: new Date().toISOString(), published_by_email: m.user.email, translations, translation_cost_usd: cost }).eq('id', id);
  // owners and managers of the companies it is for are emailed once, after the response (a re-publish does not email again)
  if (!a!.emailed_at) after(() => emailUpdate(id).catch(() => {}));
  revalidatePath('/admin/updates');
  back(`saved=${encodeURIComponent(`Published in ${Object.keys(translations).length + 1} languages. Owners and managers are being emailed.`)}`);
}

export async function withdrawUpdate(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id') || ''), to = form.get('to') === 'draft' ? 'draft' : 'withdrawn';
  await supabaseAdmin().from('announcements').update({ status: to }).eq('id', id);
  revalidatePath('/admin/updates');
  back('saved=1');
}

// An update that is not relevant to circulate is deleted outright. Only a draft or a withdrawn update: a published
// one is withdrawn first, so nothing disappears from under people mid-read. Read marks go with it (on delete cascade).
export async function deleteUpdate(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id') || '');
  const { error } = await supabaseAdmin().from('announcements').delete().eq('id', id).in('status', ['draft', 'withdrawn']);
  if (error) back(`error=${encodeURIComponent(error.message)}`);
  revalidatePath('/admin/updates');
  back(`saved=${encodeURIComponent('Deleted.')}`);
}

// A picture for a draft: a screenshot of the feature, shown in the email and on the desk. It is stored in merch-media
// under updates/<id>/ (served without sign-in by /api/media/update) and written into the text as an image line,
// either as the lead image (after the summary) or at the end, from where it can be moved under any section.
export async function addUpdateImage(form: FormData) {
  await requireAdmin();
  const id = String(form.get('id') || ''), caption = String(form.get('caption') || '').replace(/[\[\]\n]/g, ' ').trim().slice(0, 140), lead = form.get('place') === 'lead';
  const f = form.get('file');
  if (!(f instanceof File) || !f.size) back(`error=${encodeURIComponent('Choose an image first.')}`);
  const file = f as File, ext = MEDIA_TYPES[file.type];
  if (!ext) back(`error=${encodeURIComponent('The image must be PNG, JPEG or WebP.')}`);
  if (file.size > 4 * 1024 * 1024) back(`error=${encodeURIComponent('The image must be 4 MB or smaller.')}`);
  const sb = supabaseAdmin();
  const { data: a } = await sb.from('announcements').select('id, body, status').eq('id', id).maybeSingle();
  if (!a || a.status !== 'draft') back(`error=${encodeURIComponent('Images are added to drafts only.')}`);
  const path = `updates/${id}/${randomUUID().replace(/-/g, '').slice(0, 12)}.${ext}`;
  const { error: up } = await sb.storage.from(MEDIA_BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (up) back(`error=${encodeURIComponent(up.message)}`);
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '');
  const line = `![${caption}](${base}/api/media/update?p=${encodeURIComponent(path)})`;
  const blocks = a!.body.split(/\n\s*\n/);
  const body = lead ? [blocks[0], line, ...blocks.slice(1)].join('\n\n') : `${a!.body.trimEnd()}\n\n${line}`;
  if (body.length > 6000) { await sb.storage.from(MEDIA_BUCKET).remove([path]); back(`error=${encodeURIComponent('The text would pass 6000 characters with this image. Shorten it first.')}`); }
  await sb.from('announcements').update({ body }).eq('id', id).eq('status', 'draft');
  revalidatePath('/admin/updates');
  back(`saved=${encodeURIComponent(lead ? 'Image added as the lead image.' : 'Image added at the end. Move its line under the section it belongs to.')}`);
}

// The email exactly as owners and managers will get it, sent only to the VIA Labs person who asked, before publishing.
export async function sendTestUpdate(form: FormData) {
  const m = await requireAdmin();
  const id = String(form.get('id') || '');
  const { data: a } = await supabaseAdmin().from('announcements').select('number, title, body, translations, published_at').eq('id', id).maybeSingle();
  if (!a || !m.user.email) back(`error=${encodeURIComponent('Update not found.')}`);
  const base = (process.env.NEXT_PUBLIC_SUPPORT_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz').replace(/\/$/, '');
  const mail = await composeUpdateEmail(a!, 'en', `${base}/support`);
  try { await sendMail({ to: m.user.email!, ...mail, subject: `[Test] ${mail.subject}` }); } catch (e) { back(`error=${encodeURIComponent((e as Error).message)}`); }
  back(`saved=${encodeURIComponent(`Test email sent to ${m.user.email}.`)}`);
}
