// The upgrade screen's words (founder, 10 Dec 2026): shown in place of an error page, including when the root
// layout itself fails and no message provider exists (app/global-error.tsx), so they live here for all seven
// locales rather than in messages/*.json. Keep the keys the same in every language.
export const UPGRADING = {
  en: { title: 'We are upgrading our services', body: 'VIA Merch is moving to a new version. This usually takes less than a minute, and nothing you have saved is lost. This page will try again by itself.', retry: 'Try again now', trying: 'Trying again…', still: 'Still not back. If this lasts more than a few minutes, tell us at the support desk.', support: 'Support desk' },
  de: { title: 'Wir aktualisieren unsere Dienste', body: 'VIA Merch wechselt auf eine neue Version. Das dauert meist weniger als eine Minute, und nichts Gespeichertes geht verloren. Diese Seite versucht es selbst erneut.', retry: 'Jetzt erneut versuchen', trying: 'Neuer Versuch…', still: 'Noch nicht zurück. Wenn es länger als ein paar Minuten dauert, melden Sie sich beim Support.', support: 'Support' },
  bn: { title: 'আমরা আমাদের পরিষেবা আপগ্রেড করছি', body: 'VIA Merch নতুন সংস্করণে যাচ্ছে। সাধারণত এক মিনিটেরও কম সময় লাগে, এবং আপনার সংরক্ষিত কিছুই হারাবে না। এই পাতা নিজেই আবার চেষ্টা করবে।', retry: 'এখনই আবার চেষ্টা করুন', trying: 'আবার চেষ্টা করা হচ্ছে…', still: 'এখনও ফেরেনি। কয়েক মিনিটের বেশি চললে সাপোর্ট ডেস্কে জানান।', support: 'সাপোর্ট ডেস্ক' },
  zh: { title: '我们正在升级服务', body: 'VIA Merch 正在切换到新版本。通常不到一分钟即可完成，您已保存的内容不会丢失。此页面会自动重试。', retry: '立即重试', trying: '正在重试…', still: '仍未恢复。如果持续超过几分钟，请通过支持服务台告诉我们。', support: '支持服务台' },
  vi: { title: 'Chúng tôi đang nâng cấp dịch vụ', body: 'VIA Merch đang chuyển sang phiên bản mới. Việc này thường mất chưa đến một phút và mọi thứ bạn đã lưu đều không bị mất. Trang này sẽ tự thử lại.', retry: 'Thử lại ngay', trying: 'Đang thử lại…', still: 'Vẫn chưa hoạt động lại. Nếu kéo dài hơn vài phút, hãy báo cho chúng tôi qua bộ phận hỗ trợ.', support: 'Bộ phận hỗ trợ' },
  es: { title: 'Estamos actualizando nuestros servicios', body: 'VIA Merch está pasando a una nueva versión. Suele tardar menos de un minuto y no se pierde nada de lo que has guardado. Esta página volverá a intentarlo sola.', retry: 'Reintentar ahora', trying: 'Reintentando…', still: 'Todavía no ha vuelto. Si dura más de unos minutos, avísanos en el servicio de soporte.', support: 'Soporte' },
  ja: { title: 'サービスをアップグレードしています', body: 'VIA Merch は新しいバージョンに切り替わっています。通常は1分以内に終わり、保存済みの内容は失われません。このページは自動的に再試行します。', retry: '今すぐ再試行', trying: '再試行しています…', still: 'まだ復旧していません。数分以上続く場合はサポートデスクにお知らせください。', support: 'サポートデスク' },
} as const;
export type UpgradingLocale = keyof typeof UPGRADING;

// the picker's cookie, else the page's lang, else the browser's language, else English
export function upgradingLocale(): UpgradingLocale {
  const ok = (l: string | undefined | null): UpgradingLocale | null => { const k = (l || '').slice(0, 2).toLowerCase(); return k in UPGRADING ? (k as UpgradingLocale) : null; };
  if (typeof document === 'undefined') return 'en';
  return ok(document.cookie.match(/(?:^|; )merch_locale=([^;]+)/)?.[1]) || ok(document.documentElement.lang) || ok(navigator.language) || 'en';
}
