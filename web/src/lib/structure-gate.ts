// The gate on /structure (founder, 17 Dec 2026): one password, for the founder only for now. The password is not
// in the repository, only its salted hash; the cookie is a MAC made with a key derived from MERCH_TOKEN_KEY, so it
// opens nothing else. Attempts are counted in merch.fixer_hits (keys salted, kept two days). Server only.
import crypto from 'node:crypto';

const PASS_HASH = 'c3d07bb43b744a0b7ed8c71697efd1e94b7c95304bfc0eb4014de2240db3e055';
export const COOKIE = 'merch_structure';
export const PER_IP_A_DAY = 8;
export const ALL_A_DAY = 40;

const key = () => {
  const k = process.env.MERCH_TOKEN_KEY || '';
  if (!k) throw new Error('MERCH_TOKEN_KEY is not set');
  return crypto.createHmac('sha256', Buffer.from(k, 'base64')).update('via-merch-structure-v1').digest();
};
const same = (a: Buffer, b: Buffer) => a.length === b.length && crypto.timingSafeEqual(a, b);

export const passOk = (pw: string) => same(crypto.createHash('sha256').update('via-merch-structure:' + pw.trim()).digest(), Buffer.from(PASS_HASH, 'hex'));
// changes with the password, so a new password ends every open visit
export const cookieValue = () => crypto.createHmac('sha256', key()).update('open:' + PASS_HASH).digest('base64url');
export const cookieOk = (v: string | undefined) => !!v && same(Buffer.from(v), Buffer.from(cookieValue()));
export const hitKey = (v: string) => crypto.createHmac('sha256', key()).update('hit:' + v).digest('hex').slice(0, 32);
