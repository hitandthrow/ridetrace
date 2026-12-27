import {
  $,
  icon,
  label,
  toast
} from './ui.js';
import {
  MAPS_KEY,
  POLL_MS,
  AVATAR_RESOLVER
} from './config.js';
import {
  API,
  parseID,
  normalize,
  titles
} from './trip.js';
import {
  loadGoogle
} from './google.js';
import {refreshTraffic} from './traffic.js';
import {
  avatarURL
} from './avatar.js';
import {
  resetSheet,
  expandSheet
} from './sheet.js';
import {
  showMap,
  themeMap
} from './map.js';

document.querySelectorAll('[data-i]').forEach(i => i.outerHTML = icon(i.dataset.i));
// Load the compiled Astryx components only once a ride is opened.
let widgets, widgetsLoading;

function drawWidgets(s) {
  if (!s?.trip || session !== s) return;
  if (!widgets) {
    widgetsLoading ??= import('../vendor/ride.js').then(module => {
      widgets = module;
      drawWidgets(session);
    }).catch(() => {}); // plain HTML metadata and initials remain available
    return;
  }
  widgets.renderAvatar($('avatar'), s.trip.name || 'Rapido', s.image);
  widgets.renderDetails($('extra'), {
    'Estimated fare': $('fare').textContent,
    'Payment': $('payment').textContent,
    'Trip ID': $('code').textContent
  });
}
let key = MAPS_KEY,
  session, mapsBroken = false, googleReady = false;
const homeMap = {home: true, path: []};
const put = (id, text) => $(id).textContent = text;
const setError = (message = '', id = '') => {
  $('error').hidden = !message;
  $('error').firstElementChild.textContent = message;
  $('official').hidden = !id;
  if (id) $('official').href = 'https://trk.rapido.bike/RAPIDO/' + id;
  else $('official').removeAttribute('href');
  $('trip').setAttribute('aria-invalid', String(!!message));
};

function busy(active) {
  $('submit').disabled = active;
  $('submit').innerHTML = active ? 'Tracking…' + icon('loader-circle') : 'Track ride' + icon('arrow-right');
  $('submit').querySelector('svg').classList.toggle('loading', active);
}

function clearRide() {
  session?.controller.abort();
  clearTimeout(session?.timer);
  session = null;
  document.body.classList.remove('tracking');
  resetSheet();
  $('otp').removeAttribute('aria-label');
  $('otpRow').hidden = true;
  $('ride').hidden = true;
  $('extra').hidden = true;
  $('more').setAttribute('aria-expanded', 'false');
  widgets?.clear($('avatar'));
  widgets?.clear($('extra'));
  $('avatar').replaceChildren();
  $('avatar').removeAttribute('aria-label');
  $('call').removeAttribute('href');
  $('shareUrl').value = '';
  for (const id of ['name', 'vehicle', 'plate', 'code', 'pickup', 'drop', 'payment', 'fare', 'otp', 'source', 'eta', 'updated', 'warning']) put(id, '');
  $('warning').hidden = true;
  $('home').hidden = false;
  $('sheetContent').scrollTop = 0;
  busy(false);
  setError();
  history.replaceState(null, '', location.pathname);
}

function home() {
  clearRide();
  $('trip').value = '';
  inputChanged();
  showMap(homeMap, googleReady ? 'google' : 'city', true);
}

function newSession(kind, id = '') {
  clearRide();
  const s = {
    kind,
    id,
    controller: new AbortController(),
    errors: 0,
    started: false,
    photo: '',
    engine: kind === 'live' && googleReady ? 'google' : 'streets'
  };
  session = s;
  return s;
}

function inputChanged() {
  if (session && !session.trip) clearRide();
  $('clear').hidden = !$('trip').value;
  $('paste').hidden = !$('clear').hidden;
  setError();
}
$('trip').oninput = inputChanged;
$('clear').onclick = () => {
  $('trip').value = '';
  inputChanged();
  $('trip').focus()
};
$('paste').onclick = async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return toast('Clipboard is empty.');
    $('trip').value = text.trim();
    inputChanged();
  } catch {
    toast('Paste the link directly into the field.')
  }
  $('trip').focus();
};
$('back').onclick = () => {
  home();
  if (!matchMedia('(pointer:coarse)').matches) $('trip').focus({
    preventScroll: true
  })
};
$('more').onclick = () => {
  const open = $('extra').hidden;
  $('extra').hidden = !open;
  $('more').setAttribute('aria-expanded', String(open));
  if (open) expandSheet();
};
$('otp').onclick = () => {
  session.reveal = !session.reveal;
  updateOTP(session)
};

function updateOTP(s) {
  const value = s.trip.otp;
  $('otpRow').hidden = !value || s.started || !!s.errors || document.hidden;
  if ($('otpRow').hidden) {
    s.reveal = false;
    $('otp').replaceChildren();
    $('otp').removeAttribute('aria-label');
    return;
  }
  $('otp').textContent = s.reveal ? value : '••••';
  $('otp').insertAdjacentHTML('beforeend', icon(s.reveal ? 'eye-off' : 'eye'));
  $('otp').setAttribute('aria-label', s.reveal ? 'Hide OTP ' + value : 'Reveal OTP');
}

async function avatar(s) {
  const {
    name,
    photo
  } = s.trip;
  const id = name + '|' + photo;
  if (id === s.photo && (!s.retryPhotoAt || Date.now() < s.retryPhotoAt)) return;
  s.retryPhotoAt = 0;
  s.photo = id;
  s.image = '';
  const letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map(x => Array.from(x)[0]).join('').toUpperCase();
  put('avatar', letters || 'R');
  $('avatar').setAttribute('aria-label', name || 'Captain');
  if (s.kind !== 'live' || !photo) return;
  const url = await avatarURL(photo, AVATAR_RESOLVER,
    AbortSignal.any([s.controller.signal, AbortSignal.timeout(12000)]));
  if (session !== s || s.photo !== id) return;
  if (!url) {
    if (AVATAR_RESOLVER) s.retryPhotoAt = Date.now() + 60000;
    return;
  }
  s.image = url;
  drawWidgets(s);
}

function clock(s) {
  if (!s?.trip || s.kind !== 'live') return;
  const secs = Math.floor((Date.now() - s.received) / 1000);
  put('updated', secs < 5 ? 'Updated just now' : secs < 60 ? 'Updated ' + secs + 's ago' : 'Updated ' + Math.floor(secs / 60) + 'm ago');
}
setInterval(() => clock(session), 1000);

function updateEstimate(s) {
  if (session !== s) return;
  const traffic = Number.isFinite(s.traffic?.minutes);
  const value = traffic ? s.traffic.minutes : s.trip.eta;
  const available = Number.isFinite(value) && !s.errors;
  $('estimate').hidden = !available;
  put('eta', available ? value + ' min' : '');
  put('source', available ? (traffic ? 'Google Maps' : 'Rapido') : '');
  const leg = s.trip.phase === 'pickup' ? 'pickup' : 'drop-off';
  $('estimate').title = available ? (traffic ? 'Traffic-aware ETA to ' : 'Rapido ETA to ') + leg : '';
}

function refreshEstimate(s) {
  if (!document.hidden) refreshTraffic(s, () => updateEstimate(s));
  updateEstimate(s);
}

function switchMap() {
  const s = session;
  if (!s?.trip) {
    showMap(homeMap, googleReady ? 'google' : 'city');
  } else if (s.kind === 'live') {
    s.engine = googleReady ? 'google' : 'streets';
    showMap(s.trip, s.engine);
    refreshEstimate(s);
  }
}

function mapsFailure() {
  if (mapsBroken) return;
  mapsBroken = true;
  googleReady = false;
  switchMap();
  toast('Google Maps unavailable. Using OpenStreetMap.');
}
window.addEventListener('mapsfailed', mapsFailure);
async function enableGoogle() {
  if (!key || mapsBroken || googleReady) return;
  try {
    await loadGoogle(key);
    if (mapsBroken) return;
    googleReady = true;
    switchMap();
  } catch {
    mapsFailure();
  }
}

function render(s, trip) {
  const first = !s.trip,
    live = s.kind === 'live';
  if (s.trip?.phase !== trip.phase || s.trip?.otp !== trip.otp) s.reveal = false;
  if (trip.phase === 'ride' || trip.terminal) s.started = true;
  if (s.started) trip.otp = '';
  s.trip = trip;
  s.received = Date.now();
  if (first) {
    busy(false);
    $('home').hidden = true;
    $('ride').hidden = false;
    $('sheetContent').scrollTop = 0;
    $('share').hidden = !live;
    document.body.classList.add('tracking');
    $('trip').blur();
    resetSheet();
    if (live) history.replaceState(null, '', location.pathname + '#id=' + s.id);
    $('trip').value = '';
    if (!$('modal').open) $('back').focus({
      preventScroll: true
    });
  }
  $('warning').hidden = true;
  $('state').classList.toggle('live', live && !trip.terminal);
  put('state', live ? (trip.terminal ? 'Ride ended' : 'Live tracking') : 'Snapshot');
  put('phase', titles[trip.phase]);
  put('name', trip.name || 'Rapido captain');
  put('vehicle', [trip.rating, trip.service].filter(Boolean).join(' · '));
  if (trip.rating) $('vehicle').insertAdjacentHTML('afterbegin', icon('star'));
  put('plate', trip.number);
  $('plate').hidden = !trip.number;
  avatar(s);
  $('call').hidden = !live || !trip.phone || trip.terminal;
  if (!$('call').hidden) $('call').href = 'tel:' + trip.phone;
  else $('call').removeAttribute('href');
  put('pickup', trip.from || 'Address unavailable');
  put('drop', trip.to || 'Address unavailable');
  put('fare', trip.fare ? '₹' + trip.fare : '—');
  put('payment', trip.payment || '—');
  put('code', trip.code || s.id || '—');
  updateOTP(s);
  drawWidgets(s);
  showMap(trip, s.engine, first);
  refreshEstimate(s);
  if (live) {
    clock(s);
  } else put('updated', 'Saved position · No live updates');
}

async function poll(s) {
  if (s !== session || s.pending || s.stopped || document.hidden) return;
  clearTimeout(s.timer);
  s.pending = true;
  let trip, permanent = false;
  const controller = new AbortController();
  const abort = () => controller.abort();
  s.controller.signal.addEventListener('abort', abort, {
    once: true
  });
  const timeout = setTimeout(abort, 12000);
  try {
    const response = await fetch(API + '/api/track/' + encodeURIComponent(s.id), {
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      referrerPolicy: 'no-referrer'
    });
    permanent = [400, 404, 410, 422].includes(response.status);
    if (response.ok) {
      trip = normalize(await response.json());
      permanent = !trip;
    }
  } catch {} finally {
    clearTimeout(timeout);
    s.controller.signal.removeEventListener('abort', abort);
    s.pending = false;
  }
  if (session !== s) return;
  if (!trip) {
    const message = permanent ? 'Trip unavailable. Check the link or ask for a new one.' :
      'Can’t reach Rapido. Check your connection or open the original tracker.';
    if (!s.trip) {
      const id = s.id;
      clearRide();
      setError(message, id);
      $('error').scrollIntoView({
        block: 'nearest'
      });
      return;
    }
    s.errors++;
    s.reveal = false;
    updateOTP(s);
    $('warning').hidden = false;
    put('warning', permanent ? 'Trip unavailable. Showing the last received position.' : 'Updates interrupted. Showing the last position while we retry.');
    put('state', permanent ? 'Tracking ended' : 'Reconnecting');
    $('state').classList.remove('live');
    refreshEstimate(s);
    if (permanent) {
      s.stopped = true;
      $('otpRow').hidden = true;
      $('call').hidden = true;

      return
    }
  } else {
    s.errors = 0;
    render(s, trip);
    if (trip.terminal) {
      s.stopped = true;
      return
    }
  }
  if (!document.hidden) s.timer = setTimeout(() => poll(s), Math.min(60000, POLL_MS * 2 ** s.errors));
}
$('search').onsubmit = e => {
  e.preventDefault();
  const id = parseID($('trip').value);
  if (!id) {
    setError('Enter a Rapido tracking link or an alphanumeric trip ID.');
    $('trip').focus();
    return
  }
  $('trip').blur();
  const s = newSession('live', id);
  busy(true);
  poll(s);
};
document.addEventListener('visibilitychange', () => {
  const s = session;
  if (!s) return;
  clearTimeout(s.timer);
  if (document.hidden) {
    s.reveal = false;
    if (s.trip) updateOTP(s);
    return
  }
  if (s.kind === 'snapshot') updateOTP(s);
  if (s.kind === 'live') poll(s);
});

$('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark');
  label('theme', dark ? 'sun' : 'moon', dark ? 'Light mode' : 'Dark mode');
  themeMap();
  drawWidgets(session);
};

function dialog(share = false) {
  put('title', share ? 'Share ride' : 'How it works');
  $('manual').hidden = !share;
  $('guide').hidden = share;
  $('keyForm').hidden = !!key;
  put('keyStatus', mapsBroken ? 'Google Maps could not load. Check the browser key and reload.' :
    key ? 'Google Maps uses the captain’s position and live traffic to estimate arrival. The line on the map comes from Rapido. Google may estimate a different path. If Google cannot estimate arrival, the time shown is from Rapido.' :
    'Enter a restricted browser key with Maps JavaScript API and Routes API enabled for Google Maps and traffic estimates. Usage charges may apply. Otherwise, the map uses OpenStreetMap and ETA comes from Rapido.');
  $('modal').showModal();
}
$('help').onclick = () => dialog();
$('close').onclick = () => $('modal').close();
$('modal').onclose = () => {
  $('json').value = '';
  $('shareUrl').value = '';
  put('jsonError', '');
  $('keyForm').reset();
  $('settings').open = false;
};
$('keyForm').onsubmit = e => {
  e.preventDefault();
  key = e.target.querySelector('input').value.trim();
  $('modal').close();
  enableGoogle();
  toast('Google Maps key set for this tab.');
};
$('preview').onclick = () => {
  let trip;
  try {
    trip = normalize(JSON.parse($('json').value))
  } catch {}
  if (!trip) return put('jsonError', 'Paste a valid ride response.');
  $('modal').close();
  render(newSession('snapshot'), trip);
};
$('share').onclick = async () => {
  const url = location.href;
  try {
    if (navigator.share) await navigator.share({
      title: 'Follow my Rapido ride',
      url
    });
    else {
      await navigator.clipboard.writeText(url);
      toast('Private ride link copied.')
    }
  } catch (e) {
    if (e.name === 'AbortError') return;
    dialog(true);
    $('shareUrl').value = url;
    $('shareUrl').select();
  }
};
const initial = new URLSearchParams(location.hash.slice(1)).get('id') || new URLSearchParams(location.search).get('id');
home();
enableGoogle();
if (initial) {
  $('trip').value = initial;
  inputChanged();
  $('search').requestSubmit();
}
