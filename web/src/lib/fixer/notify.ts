// The fixer's emails through lib/mail.ts (Resend, the branded wrapper): the result link to the visitor, and a note
// to Richard for every new lead (ADMIN_NOTIFY_EMAIL, the same address as access requests). Server only.
import { brandedHtml, sendMail } from '@/lib/mail';
import { fixT, isFixLocale } from './locale';
import { sign } from './token';
import type { FixResult } from './types';

const APP = () => process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz';
export const resultUrl = (runId: string, expiresAt: Date) => `${APP()}/fix/r/${sign('r', runId, expiresAt)}`;

export async function mailResult(to: string, runId: string, expiresAt: Date, result: FixResult) {
  const locale = isFixLocale(result.locale) ? result.locale : 'en';
  const t = await fixT(locale);
  const c = result.counts;
  const n = c.late + c.atRisk + c.exfRisk + c.chatNotInWip + c.unanswered;
  const url = resultUrl(runId, expiresAt);
  const date = expiresAt.toISOString().slice(0, 10);
  const subject = t('mail.subject', { n });
  const counts = t('mail.counts', { pos: c.pos, late: c.late, atRisk: c.atRisk, exf: c.exfRisk, chat: c.chatNotInWip });
  const foot = `${t('mail.foot')} ${t('mail.footLink')}: ${APP()}/#request-access`;
  await sendMail({ to, subject, text: `${counts}\n\n${t('mail.cta')}: ${url}\n\n${t('mail.expires', { date })}\n\n${foot}`, html: brandedHtml({ title: t('mail.title'), paragraphs: [counts], cta: { label: t('mail.cta'), url }, footnote: `${t('mail.expires', { date })} ${foot}` }) });
}

export async function notifyLead(l: { company: string; name: string; email: string; role: string; consent: boolean; stats: { pos: number; factories: number; flags: number; languages: string[] }; country: string | null }) {
  const to = process.env.ADMIN_NOTIFY_EMAIL; if (!to) return;
  const adminUrl = `${APP()}/admin/requests`;
  const lines = [`${l.name} <${l.email}>`, `${l.role}${l.country ? ', ' + l.country : ''}${l.consent ? ' · wants to see VIA Merch on their desk' : ''}`, `${l.stats.pos} POs, ${l.stats.factories} factories, ${l.stats.flags} flags${l.stats.languages.length ? ', languages ' + l.stats.languages.join(', ') : ''}`];
  await sendMail({ to, subject: `VIA Merch WIP fixer lead: ${l.company}`, text: `${lines.join('\n')}\n\nAdmin: ${adminUrl}`, html: brandedHtml({ title: `WIP fixer lead: ${l.company}`, paragraphs: lines, cta: { label: 'Open access requests', url: adminUrl } }) }).catch((e) => console.error('[fixer] alert to VIA not sent:', e instanceof Error ? e.message : e));
}
