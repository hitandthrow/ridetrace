import { imagePath, signedImage } from '../js/avatar.js';

const site = process.env.SITE_ORIGIN || 'https://hitandthrow.github.io';

export default {
  async fetch(request) {
    if (request.headers.get('Origin') !== site) return new Response(null, { status: 403 });
    const headers = {
      'Access-Control-Allow-Origin': site,
      'Vary': 'Origin',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    const empty = status => new Response(null, { status, headers });
    if (request.method !== 'POST') return empty(405);
    if (!/^text\/plain(?:;|$)/i.test(request.headers.get('Content-Type') || '')) return empty(415);
    if (Number(request.headers.get('Content-Length')) > 1500) return empty(413);
    // Keep the image path out of the function URL and access logs.
    const path = imagePath(await request.text());
    if (!path) return empty(400);
    try {
      const res = await fetch('https://trk-api.rapido.bike/api/static/' + path, {
        headers: {
          Accept: 'application/json',
          Origin: 'https://trk.rapido.bike',
          Referer: 'https://trk.rapido.bike/',
          'User-Agent': 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36'
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return empty([400, 404, 410].includes(res.status) ? 404 : 502);
      const url = signedImage((await res.json()).url);
      return url ? Response.json({ url }, { headers }) : empty(404);
    } catch {
      return empty(502);
    }
  }
};
