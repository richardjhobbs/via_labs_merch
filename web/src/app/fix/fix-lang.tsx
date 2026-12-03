'use client';
// Language picker for /fix: the app's seven languages plus Hindi. Sets the same merch_locale cookie as the app picker.
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Flag } from '@/components/lang-switch';
import type { Locale } from '@/i18n/locales';
import { FIX_LOCALES, FIX_LOCALE_NAMES, type FixLocale } from '@/lib/fixer/locale-names';

function India({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={Math.round((size * 2) / 3)} viewBox="0 0 30 20" aria-hidden="true" style={{ display: 'block', borderRadius: 2, boxShadow: '0 0 0 1px rgba(0,0,0,.12)' }}>
      <rect width="30" height="6.67" fill="#FF9933" /><rect y="6.67" width="30" height="6.67" fill="#fff" /><rect y="13.33" width="30" height="6.67" fill="#138808" />
      <circle cx="15" cy="10" r="2.6" fill="none" stroke="#000080" strokeWidth=".6" />
    </svg>
  );
}

export function FixLang() {
  const locale = useLocale() as FixLocale;
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 small">
      {locale === 'hi' ? <India /> : <Flag locale={locale as Locale} />}
      <select className="input" style={{ width: 'auto', padding: '4px 8px' }} value={locale} aria-label="Language"
        onChange={(e) => { document.cookie = `merch_locale=${e.target.value}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }}>
        {FIX_LOCALES.map((l) => <option key={l} value={l}>{FIX_LOCALE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
