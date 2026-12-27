// Optional module Worker. Only the static avatar path reaches Rapido.
import {
  imagePath,
  signedImage
} from '../js/avatar.js';
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (request.method !== 'GET' || url.pathname !== '/' || !origin ||
      !env.SITE_ORIGIN || origin !== env.SITE_ORIGIN) {
      return new Response(null, {
        status: 403
      });
    }
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    };
    const empty = status => new Response(null, {
      status,
      headers
    });
    const path = imagePath(url.searchParams.get('u'));
    if (!path) return empty(400);
    try {
      const res = await fetch('https://trk-api.rapido.bike/api/static/' + path, {
        headers: {
          Accept: 'application/json',
          Origin: 'https://trk.rapido.bike',
          Referer: 'https://trk.rapido.bike/'
        },
        redirect: 'error',
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) return empty(404);
      const photo = signedImage((await res.json()).url);
      return photo ? Response.json({
        url: photo
      }, {
        headers
      }) : empty(404);
    } catch {
      return empty(502);
    }
  }
};