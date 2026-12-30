// /how-it-works: the client guide "How your VIA Merch agent works" (lib/agent-doc.ts), open to anyone with the link.
// A route, not a page: the guide is a self-contained document with its own styles. English only.
import { AGENT_DOC } from '@/lib/agent-doc';

export const dynamic = 'force-static';

export function GET() {
  return new Response(AGENT_DOC, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex' } });
}
