'use client';
// Develop / Produce: shown only to people who hold both tracks. The pressed side lights at once and the page
// underneath stays on screen until the other track's My day is ready (founder, 9 Dec 2026: the switch was a
// plain form whose redirect left a blank screen for a second or two). Without JavaScript it is still a form.
import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { switchTrack, setTrack } from '@/app/app/[tenant]/track-actions';
import type { Track } from '@/lib/tracks';

export function TrackSwitch({ slug, track, labels, compact }: { slug: string; track: Track; labels: Record<Track, string>; compact?: boolean }) {
  const router = useRouter(), path = usePathname();
  const [pending, start] = useTransition();
  const [want, setWant] = useState<Track>(track);
  useEffect(() => { if (!pending) setWant(track); }, [track, pending]);
  const home = `/app/${slug}`;
  // the other track's My day is fetched ahead, so the switch is one cookie write and a render already on its way
  useEffect(() => { router.prefetch(home); }, [router, home]);
  const go = (t: Track) => {
    if (pending || t === want) return;
    setWant(t);
    start(async () => {
      const ok = await setTrack(slug, t);
      if (!ok) { setWant(track); return; }
      if (path === home) router.refresh(); else router.push(home);
    });
  };
  return (
    <form action={switchTrack} onSubmit={(e) => e.preventDefault()} className={`seg ${compact ? 'sm' : ''}`} aria-label="Track" aria-busy={pending}>
      <input type="hidden" name="tenant" value={slug} />
      {(['development', 'production'] as Track[]).map((t) => (
        <button key={t} name="track" value={t} className={want === t ? 'on' : ''} aria-pressed={want === t} onClick={() => go(t)}>
          {pending && want === t && <span className="spinner" style={{ width: 10, height: 10, marginRight: 5, borderWidth: 1.5 }} aria-hidden />}{labels[t]}
        </button>
      ))}
    </form>
  );
}
