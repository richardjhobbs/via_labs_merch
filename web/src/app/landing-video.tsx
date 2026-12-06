'use client';
// The landing video: starts by itself with the sound off (browsers only allow a muted start), captions on in the
// page's language, and the person can unmute from the controls. React does not write `muted` into the served HTML,
// so it is set on the element before play() is called. No automatic start for people who ask for reduced motion.
import { useEffect, useRef } from 'react';
import { LOCALES, LOCALE_NAMES } from '@/i18n/locales';

export function LandingVideo({ locale }: { locale: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    v.muted = true;
    v.play().catch(() => {});
  }, []);
  return (
    <video ref={ref} className="lp-video" controls muted playsInline preload="metadata" poster="/video/via-merch-intro.jpg" src="/video/via-merch-intro.mp4">
      {LOCALES.map((l) => <track key={l} kind="captions" srcLang={l} label={LOCALE_NAMES[l]} src={`/video/via-merch-intro.${l}.vtt`} default={l === locale} />)}
    </video>
  );
}
