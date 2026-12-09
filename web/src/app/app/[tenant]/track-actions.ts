'use server';
// The track switch: a cookie per workspace, like the language cookie, so lists, queue, briefing and the
// assistant all read the same track. Only a track the person holds can be chosen.
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireTenant } from '@/lib/tenant';
import { supabaseServer } from '@/lib/supabase/server';
import { isTrack, memberTracks, trackCookie } from '@/lib/tracks';

// Sets the cookie for a track the person holds; false when it is not theirs to choose.
async function choose(slug: string, track: string) {
  const { tenant, membership } = await requireTenant(slug);
  const sb = await supabaseServer();
  const { data: t } = await sb.from('tenants').select('settings').eq('id', tenant.id).single();
  const allowed = memberTracks(membership, t?.settings as { tracks?: { development?: boolean } });
  if (!isTrack(track) || !allowed.includes(track)) return false;
  (await cookies()).set(trackCookie(slug), track, { path: '/', sameSite: 'lax', secure: process.env.NODE_ENV === 'production', httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  return true;
}

// The switch in the browser: the cookie only, and the switch itself moves the page so nothing goes blank.
export async function setTrack(slug: string, track: string) { return choose(slug, track); }

// The same switch as a plain form, for a browser without JavaScript.
export async function switchTrack(form: FormData) {
  const slug = String(form.get('tenant'));
  await choose(slug, String(form.get('track')));
  redirect(`/app/${slug}`);
}
