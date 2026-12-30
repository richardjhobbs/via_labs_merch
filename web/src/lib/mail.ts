// Transactional email through Resend (already configured for VIA Labs).
// Every message uses the same branded wrapper as the Supabase sign-in template (web/emails/magic-link.html):
// the VIA Merch stacked mark, one heading, short paragraphs, an optional button, the VIA Labs footer.
import { firstSentence, type ParsedUpdate } from '@/lib/helpdesk/update-format';
const APP = process.env.NEXT_PUBLIC_APP_URL || 'https://merch.getvia.xyz';

export function brandedHtml({ title, paragraphs, cta, footnote }: { title: string; paragraphs: string[]; cta?: { label: string; url: string }; footnote?: string }) {
  const ps = paragraphs.map((p) => `<p style="margin:12px 0 0 0;font-size:15px;line-height:1.55;color:#3d4944;">${esc(p)}</p>`).join('');
  const button = cta ? `<div style="margin:22px 0 0 0;"><a href="${esc(cta.url)}" style="display:inline-block;background:#0a4a3a;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px;">${esc(cta.label)}</a></div>
        <p style="margin:12px 0 0 0;font-size:12.5px;line-height:1.55;color:#6b7772;">Or copy this link: <a href="${esc(cta.url)}" style="color:#0a4a3a;word-break:break-all;">${esc(cta.url)}</a></p>` : '';
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5;padding:32px 16px;font-family:Inter,-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#15201c;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border:1px solid #e3e8e5;border-radius:12px;">
      <tr><td style="padding:28px 32px 0 32px;"><img src="${APP}/via-merch-black.png" alt="VIA Merch" width="88" height="56" style="height:56px;width:auto;display:block;"></td></tr>
      <tr><td style="padding:24px 32px 0 32px;"><div style="font-size:20px;font-weight:600;letter-spacing:-.01em;">${esc(title)}</div>${ps}${button}</td></tr>
      <tr><td style="padding:24px 32px 28px 32px;">${footnote ? `<p style="margin:0 0 12px 0;font-size:12.5px;line-height:1.55;color:#6b7772;">${esc(footnote)}</p>` : ''}<p style="margin:0;font-size:12.5px;color:#6b7772;">VIA Labs Pte. Ltd. · <a href="https://getvia.xyz" style="color:#0a4a3a;">getvia.xyz</a> · <a href="mailto:contact@getvia.xyz" style="color:#0a4a3a;">contact@getvia.xyz</a></p></td></tr>
    </table>
  </td></tr>
</table>`;
}

export async function sendMail({ to, subject, text, html }: { to: string; subject: string; text: string; html?: string }) {
  // sample and test people (reserved domains: .example, .invalid, .test, .localhost, example.com/net/org) are never emailed
  if (/@([^@]+\.)?(example|invalid|test|localhost)$|@(.+\.)?example\.(com|net|org)$/i.test(to.trim())) { console.info('[mail] reserved test address, not sent:', subject); return { skipped: true }; }
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.warn('[mail] RESEND_API_KEY missing; not sent:', subject); return { skipped: true }; }
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'VIA Merch <merch@getvia.xyz>', to, subject, text, html: html || brandedHtml({ title: subject, paragraphs: text.split(/\n\n+/) }) }),
  });
  if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// An update from VIA Labs, as a short email: the headline, one line of summary, the lead image, then each section's
// headline with the headlines of its points (never the full text), and one button to the full update on the desk.
// Everything past that is on the desk, so the email reads in under a minute.
export function updateEmailHtml({ title, label, update, cta, maxSections = 3, maxItems = 3 }: { title: string; label: string; update: ParsedUpdate; cta: { label: string; url: string }; maxSections?: number; maxItems?: number }) {
  const mono = `font-family:'JetBrains Mono',SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;letter-spacing:.08em;text-transform:uppercase;`;
  const img = (u: { url: string; caption: string }, top = 20) => `<div style="margin:${top}px 0 0 0;"><img src="${esc(u.url)}" alt="${esc(u.caption)}" width="456" style="display:block;width:100%;max-width:456px;height:auto;border:1px solid #e3e8e5;border-radius:8px;">${u.caption ? `<div style="${mono}margin-top:8px;color:#6b7772;text-transform:none;letter-spacing:0;font-size:12px;">${esc(u.caption)}</div>` : ''}</div>`;
  const headed = update.sections.filter((s) => s.heading || s.items.length);
  const closing = [...update.sections].reverse().find((s) => !s.heading && !s.items.length && s.paras.length)?.paras[0];
  // the update's own buttons come first (the first one solid), then the link to the full update on the desk
  const solid = 'display:inline-block;margin:0 8px 8px 0;background:#0a4a3a;border:1px solid #0a4a3a;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px;';
  const ghost = 'display:inline-block;margin:0 8px 8px 0;background:#ffffff;border:1px solid #0a4a3a;color:#0a4a3a;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px;';
  const own = (update.buttons || []).slice(0, 2).map((b, i) => `<a href="${esc(b.url)}" style="${i ? ghost : solid}">${esc(b.label)}</a>`).join('');
  let n = 0;
  const blocks = headed.slice(0, maxSections).map((s) => {
    n++;
    const shown = s.items.slice(0, maxItems);
    const rows = shown.map((it) => `<tr><td valign="top" style="padding:7px 10px 0 0;color:#0a4a3a;font-size:15px;line-height:1.4;">&#9632;</td><td style="padding:7px 0 0 0;font-size:15px;line-height:1.4;color:#15201c;${it.lead ? 'font-weight:600;' : ''}">${esc(it.lead || firstSentence(it.text))}</td></tr>`).join('');
    const para = !shown.length && s.paras[0] ? `<p style="margin:8px 0 0 0;font-size:15px;line-height:1.55;color:#3d4944;">${esc(firstSentence(s.paras[0]))}</p>` : '';
    return `<div style="margin:26px 0 0 0;border-top:1px solid #e3e8e5;padding-top:14px;">
      <div style="${mono}color:#6b7772;"><span style="color:#0a4a3a;font-weight:700;">${String(n).padStart(2, '0')}</span>&nbsp;&nbsp;${esc(s.heading || '')}</div>
      ${para}${rows ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:4px;">${rows}</table>` : ''}
      ${s.images[0] ? img(s.images[0], 16) : ''}
    </div>`;
  }).join('');
  // sections past the first few: their headlines only, so the reader still sees everything the update covers
  const rest = headed.slice(maxSections).map((s, i) => `<div style="${mono}color:#6b7772;padding:10px 0;border-top:1px solid #e3e8e5;"><span style="color:#0a4a3a;font-weight:700;">${String(maxSections + i + 1).padStart(2, '0')}</span>&nbsp;&nbsp;${esc(s.heading || (s.items[0] ? s.items[0].lead || firstSentence(s.items[0].text, 60) : ''))}</div>`).join('');
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(update.summary)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f5;padding:32px 16px;font-family:Inter,-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#15201c;">
  <tr><td align="center">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border:1px solid #e3e8e5;border-radius:12px;">
      <tr><td style="padding:24px 32px 0 32px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td><img src="${APP}/via-merch-black.png" alt="VIA Merch" width="63" height="40" style="height:40px;width:auto;display:block;"></td><td align="right" style="${mono}color:#6b7772;">${esc(label)}</td></tr></table></td></tr>
      <tr><td style="padding:22px 32px 0 32px;">
        <div style="font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-.02em;">${esc(title)}</div>
        ${update.summary ? `<p style="margin:12px 0 0 0;font-size:16px;line-height:1.5;color:#3d4944;">${esc(firstSentence(update.summary, 260, true))}</p>` : ''}
        ${update.hero ? img(update.hero) : ''}
        ${blocks}
        ${rest ? `<div style="margin-top:26px;">${rest}</div>` : ''}
        ${closing ? `<p style="margin:24px 0 0 0;font-size:15px;line-height:1.55;color:#15201c;">${esc(firstSentence(closing))}</p>` : ''}
        <div style="margin:22px 0 0 0;">${own}<a href="${esc(cta.url)}" style="${own ? ghost : solid}">${esc(cta.label)} &rarr;</a></div>
      </td></tr>
      <tr><td style="padding:28px 32px 28px 32px;"><p style="margin:0;font-size:12.5px;color:#6b7772;">VIA Labs Pte. Ltd. · <a href="https://getvia.xyz" style="color:#0a4a3a;">getvia.xyz</a> · <a href="mailto:contact@getvia.xyz" style="color:#0a4a3a;">contact@getvia.xyz</a></p></td></tr>
    </table>
  </td></tr>
</table>`;
}
