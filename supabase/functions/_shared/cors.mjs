// CORS：只回應自家網域（正式站 + *.oneiroam.workers.dev 預覽/staging），不再用 '*'。
// 不在名單內的 Origin 一律回正式站網域，瀏覽器就會擋下跨站呼叫。
const FALLBACK = 'https://www.oneiroam.com';

export function allowedOrigin(origin) {
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && !u.port && (
      u.hostname === 'www.oneiroam.com' ||
      u.hostname === 'oneiroam.com' ||
      u.hostname.endsWith('.oneiroam.workers.dev')
    )) return u.origin;
  } catch { /* invalid/absent Origin */ }
  return FALLBACK;
}

export function corsHeaders(req, allowHeaders) {
  return {
    'Access-Control-Allow-Origin': allowedOrigin(req.headers.get('Origin') || ''),
    'Access-Control-Allow-Headers': allowHeaders,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}
