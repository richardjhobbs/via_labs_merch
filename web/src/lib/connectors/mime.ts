// The outgoing email as RFC 5322 bytes: plain text alone, or multipart/mixed when files travel with it.
// Pure, so the build can test it. Limits are for the files' own bytes (base64 adds a third on the wire).
export type OutFile = { filename: string; mime: string; data: Buffer };

export const MAX_FILES = 10;
// Gmail takes 35 MB per message; most receiving servers stop at 25 MB, which is about 18 MB of files.
// Outlook: with Mail.Send alone Microsoft Graph carries files inside one request of at most 4 MB.
export const FILE_CAP: Record<string, number> = { email_gmail: 18 * 1024 * 1024, email_m365: 3 * 1024 * 1024 };
export const capFor = (kind: string | null | undefined) => FILE_CAP[kind || ''] ?? FILE_CAP.email_gmail;
export const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;

const ascii = (s: string) => /^[\x20-\x7e]*$/.test(s);
export const mimeWord = (s: string) => (ascii(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const lines = (b: Buffer) => (b.toString('base64').match(/.{1,76}/g) || []).join('\r\n');
// no header injection through a subject, an address or a file name
const flat = (s: string) => s.replace(/[\r\n\0]+/g, ' ').trim();
export const safeName = (s: string) => flat(s).replace(/["\\/]/g, '_').slice(0, 150) || 'file';
const nameParams = (name: string) => {
  const n = safeName(name);
  return ascii(n) ? `name="${n}"` : `name="${mimeWord(n)}"`;
};
const dispo = (name: string) => {
  const n = safeName(name);
  return ascii(n) ? `filename="${n}"` : `filename="${n.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(n)}`;
};

export function buildMime(m: { from: string; to: string; cc?: string[]; subject: string; body: string; files?: OutFile[]; inReplyTo?: string | null; references?: string | null; boundary?: string }): Buffer {
  const files = m.files || [];
  const head = [`From: ${flat(m.from)}`, `To: ${flat(m.to)}`, ...(m.cc?.length ? [`Cc: ${flat(m.cc.join(', '))}`] : []), `Subject: ${mimeWord(flat(m.subject))}`, 'MIME-Version: 1.0'];
  if (m.inReplyTo) { head.push(`In-Reply-To: ${flat(m.inReplyTo)}`); head.push(`References: ${flat([m.references, m.inReplyTo].filter(Boolean).join(' '))}`); }
  const text = ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', lines(Buffer.from(m.body, 'utf8'))].join('\r\n');
  if (!files.length) return Buffer.from(head.join('\r\n') + '\r\n' + text, 'utf8');
  const b = m.boundary || `via_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const parts = [text, ...files.map((f) => [`Content-Type: ${flat(f.mime) || 'application/octet-stream'}; ${nameParams(f.filename)}`, `Content-Disposition: attachment; ${dispo(f.filename)}`, 'Content-Transfer-Encoding: base64', '', lines(f.data)].join('\r\n'))];
  return Buffer.from([...head, `Content-Type: multipart/mixed; boundary="${b}"`, '', ...parts.map((p) => `--${b}\r\n${p}`), `--${b}--`, ''].join('\r\n'), 'utf8');
}
