// The fixer's languages, safe to import in the browser (locale.ts reads cookies and headers on the server).
import { LOCALES } from '@/i18n/locales';
export const FIX_LOCALES = [...LOCALES, 'hi'] as const;
export type FixLocale = (typeof FIX_LOCALES)[number];
export const FIX_LOCALE_NAMES: Record<FixLocale, string> = { en: 'English', de: 'Deutsch', bn: 'বাংলা', zh: '中文', vi: 'Tiếng Việt', es: 'Español', ja: '日本語', hi: 'हिन्दी' };
export const isFixLocale = (v: string | undefined | null): v is FixLocale => (FIX_LOCALES as readonly string[]).includes(v || '');
