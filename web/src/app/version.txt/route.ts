// Which build production runs, as plain text. An open tab keeps talking to the build it was loaded from, so
// components/build-watch.tsx reads this (a .txt path, which the middleware skips) and offers a reload when it differs.
export const dynamic = 'force-static';
export function GET() {
  return new Response(process.env.MERCH_BUILD_SHA || '', { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
