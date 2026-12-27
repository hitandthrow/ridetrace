const API = 'https://trk-api.rapido.bike';
const prefix = '/api/static/';

// Accept only an avatar path, never a trip ID, absolute proxy target or credentials.
export function imagePath(input) {
  if (typeof input !== 'string' || !input || input.length > 1500 ||
    !/^[\w/-][\w./-]*(?:\?[\w=&.%-]+)?$/.test(input) || input.startsWith('/')) return '';
  const path = input.split('?')[0];
  if (path.split('/').some(p => !p || p === '.' || p === '..')) return '';
  return input;
}

export function signedImage(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      /(^|\.)(googleapis\.com|googleusercontent\.com)$/.test(url.hostname)) return url.href;
  } catch {}
  return '';
}

export async function avatarURL(raw, resolver, signal) {
  const signed = signedImage(raw);
  if (signed) return signed;
  if (!resolver || !raw) return '';
  try {
    const source = new URL(raw, API);
    if (source.origin !== API || !source.pathname.startsWith(prefix)) return '';
    const path = imagePath(source.pathname.slice(prefix.length) + source.search);
    if (!path) return '';
    const endpoint = new URL(resolver);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) return '';
    endpoint.searchParams.set('u', path);
    const response = await fetch(endpoint, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal
    });
    if (!response.ok) return '';
    return signedImage((await response.json()).url);
  } catch {
    return '';
  }
}