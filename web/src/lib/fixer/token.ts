// Signed links for the fixer, with no new secret: the key is derived from MERCH_TOKEN_KEY (HMAC with a fixed label),
// so a fixer link can never open anything else. 'r' opens a result (emailed, 7 days); 'p' lets the browser that
// ran a preview ask for the full result. Server only.
import crypto from 'node:crypto';

const key = () => {
  const k = process.env.MERCH_TOKEN_KEY || '';
  if (!k) throw new Error('MERCH_TOKEN_KEY is not set');
  return crypto.createHmac('sha256', Buffer.from(k, 'base64')).update('via-merch-fixer-link-v1').digest();
};
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const mac = (s: string) => crypto.createHmac('sha256', key()).update(s).digest().subarray(0, 18);

export function sign(kind: 'r' | 'p', runId: string, expiresAt: Date): string {
  const body = `${kind}.${runId}.${Math.floor(expiresAt.getTime() / 1000)}`;
  return `${b64(body)}.${b64(mac(body))}`;
}

export function verify(kind: 'r' | 'p', token: string): string | null {
  const [a, s] = String(token || '').split('.');
  if (!a || !s) return null;
  let body: string;
  try { body = Buffer.from(a, 'base64url').toString(); } catch { return null; }
  const [k, id, exp] = body.split('.');
  if (k !== kind || !/^[0-9a-f-]{36}$/.test(id) || !(Number(exp) * 1000 > Date.now())) return null;
  const want = mac(body), got = Buffer.from(s, 'base64url');
  return got.length === want.length && crypto.timingSafeEqual(got, want) ? id : null;
}

// rate-limit keys: the IP and email are kept only as salted hashes
export const hashKey = (v: string) => crypto.createHmac('sha256', key()).update('hit:' + v.trim().toLowerCase()).digest('hex').slice(0, 32);
