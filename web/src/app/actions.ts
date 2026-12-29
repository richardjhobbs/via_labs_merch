'use server';
import { z } from 'zod';
import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { supabaseAdmin } from '@/lib/supabase/server';
import { sendMail, brandedHtml } from '@/lib/mail';
import { hit } from '@/lib/fixer/store';
import { hashKey } from '@/lib/fixer/token';

const Req = z.object({
  company: z.string().min(2).max(120), kind: z.enum(['buying_office', 'brand', 'factory', 'trading', 'retailer']),
  name: z.string().min(2).max(80), email: z.string().email().max(120), country: z.string().max(60).optional(), message: z.string().max(1000).optional(),
  url: z.string().max(200).optional().transform((v) => { const s = (v || '').trim(); return s ? (/^https?:[/][/]/i.test(s) ? s : 'https://' + s) : ''; }),
});

export async function requestAccess(_prev: { ok: boolean; error: string }, form: FormData) {
  if (form.get('fax')) return { ok: true, error: '' }; // honeypot
  const parsed = Req.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, error: 'Please check the form.' };
  const d = parsed.data;
  const { error } = await supabaseAdmin().from('access_requests').insert({ company: d.company, kind: d.kind, name: d.name, email: d.email.toLowerCase(), country: d.country || null, message: d.message || null, url: d.url || null });
  if (error) return { ok: false, error: 'Could not save the request. Try again.' };
  // Both emails at once; a failed one is logged and never loses the request, which the console shows either way.
  await Promise.all([
    tellVia(d).catch((e) => console.error('[access-request] alert to VIA not sent:', e instanceof Error ? e.message : e)),
    confirmToApplicant(d.email).catch((e) => console.error('[access-request] confirmation not sent:', e instanceof Error ? e.message : e)),
  ]);
  return { ok: true, error: '' };
}

async function tellVia(d: z.infer<typeof Req>) {
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (!to) { console.error('[access-request] ADMIN_NOTIFY_EMAIL is not set; no alert sent'); return; }
  const adminUrl = `${process.env.NEXT_PUBLIC_APP_URL}/admin/requests`;
  await sendMail({ to, subject: `Action needed: ${d.company} is asking for VIA Merch access`, text: `${d.name} <${d.email}>\n${d.kind}${d.country ? ', ' + d.country : ''}${d.url ? '\n' + d.url : ''}\n\n${d.message || ''}\n\nAdmin: ${adminUrl}`,
    html: brandedHtml({ title: `Waiting for your approval: ${d.company}`, paragraphs: [`${d.name} <${d.email}>`, `${d.kind.replace('_', ' ')}${d.country ? ', ' + d.country : ''}${d.url ? ' · ' + d.url : ''}`, ...(d.message ? [d.message] : [])], cta: { label: 'Open access requests', url: adminUrl } }) });
}

// The form is public, so the email repeats nothing typed into it and one address or visitor gets only a few a day.
async function confirmToApplicant(email: string) {
  const h = await headers();
  const ip = (h.get('x-forwarded-for') || '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
  if (!(await hit('ip', hashKey(`access:${ip}`), 5)) || !(await hit('email', hashKey(`access:${email}`), 2))) return;
  const t = await getTranslations('landing.request');
  const paragraphs = [t('mailBody'), t('mailNext')];
  await sendMail({ to: email, subject: t('mailSubject'), text: [...paragraphs, t('mailFoot')].join('\n\n'), html: brandedHtml({ title: t('mailSubject'), paragraphs, footnote: t('mailFoot') }) });
}
