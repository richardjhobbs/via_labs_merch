// The fixer's language: the seven app locales plus Hindi, which so far exists for /fix only (messages/hi.json holds
// the fixer namespace). Same order as src/i18n/request.ts: the merch_locale cookie, then the visitor's country,
// then Accept-Language, then English.
import { cookies, headers } from 'next/headers';
import { createTranslator } from 'next-intl';
import type en from '../../../messages/en.json';
import { isFixLocale, type FixLocale } from './locale-names';

export { FIX_LOCALES, FIX_LOCALE_NAMES, isFixLocale, type FixLocale } from './locale-names';
const BY_COUNTRY: Record<string, FixLocale> = { BD: 'bn', IN: 'hi', CN: 'zh', HK: 'zh', MO: 'zh', TW: 'zh', VN: 'vi', JP: 'ja', DE: 'de', AT: 'de', CH: 'de', ES: 'es', MX: 'es', CO: 'es', AR: 'es', PE: 'es', CL: 'es', GT: 'es' };

export async function fixLocale(): Promise<FixLocale> {
  const c = (await cookies()).get('merch_locale')?.value;
  if (isFixLocale(c)) return c;
  const h = await headers();
  const byCountry = BY_COUNTRY[(h.get('x-vercel-ip-country') || '').toUpperCase()];
  if (byCountry) return byCountry;
  for (const part of (h.get('accept-language') || '').split(',')) { const l = part.trim().split(/[-;]/)[0].toLowerCase(); if (isFixLocale(l)) return l; }
  return 'en';
}

export type FixMessages = Record<string, unknown>;
export async function fixMessages(locale: FixLocale): Promise<FixMessages> {
  const own = (await import(`../../../messages/${locale}.json`)).default as { fixer: FixMessages };
  return own.fixer;
}
export async function fixT(locale: FixLocale) {
  const messages = (await fixMessages(locale)) as unknown as (typeof en)['fixer'];
  return createTranslator({ locale, messages: { fixer: messages }, namespace: 'fixer' });
}
