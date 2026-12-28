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
  arrivalTime,
  rideHistory,
  remainingMetres,
  distanceLabel,
  directionsURL,
  titles
} from './trip.js';
import {
  loadGoogle,
  estimateRoute
} from './google.js';
import {
  avatarURL
} from './avatar.js';
import {
  resetSheet
} from './sheet.js';
import {
  showMap,
  themeMap
} from './map.js';

document.querySelectorAll('[data-i]').forEach(i => i.outerHTML = icon(i.dataset.i));
// Load the avatar component only once a ride is opened.
let widgets, widgetsLoading;

function drawWidgets(s) {
  if (!s?.trip || session !== s) return;
  if (!widgets) {
    widgetsLoading ??= import('../vendor/ride.js').then(module => {
      widgets = module;
      drawWidgets(session);
    }).catch(() => {}); // Plain text initials remain available.
    return;
  }
  widgets.renderAvatar($('avatar'), s.trip.name || 'Rapido', s.image);
}
let key = MAPS_KEY,
  session, mapsBroken = false, googleReady = false;
const build = document.documentElement.dataset.build;
const pagePath = location.pathname + (build ? '?v=' + build : '');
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

function clearRide(nextID = '') {
  session?.controller.abort();
  clearTimeout(session?.timer);
  session = null;
  document.body.classList.remove('tracking');
  resetSheet();
  $('otp').removeAttribute('aria-label');
  $('otpRow').hidden = true;
  $('ride').hidden = true;
  widgets?.clear($('avatar'));
  $('avatar').replaceChildren();
  $('avatar').removeAttribute('aria-label');
  $('call').removeAttribute('href');
  $('shareUrl').value = '';
  $('directions').removeAttribute('href');
  $('directions').hidden = true;
  put('phase', '');
  $('arrival').hidden = true;
  put('arrivalTime', '');
  $('routeSummary').hidden = true;
  for (const id of ['name', 'rating', 'service', 'serviceIcon', 'plate', 'code', 'pickup', 'drop', 'payment', 'fare', 'otp', 'distance', 'eta', 'updated', 'warning']) put(id, '');
  $('warning').hidden = true;
  $('home').hidden = false;
  $('sheetContent').scrollTop = 0;
  busy(false);
  setError();
  // Preserve a pending shared ride across reloads, including a slow map retry.
  const target = pagePath + (nextID ? '#id=' + nextID : '');
  if (target !== location.pathname + location.search + location.hash) history.replaceState(null, '', target);
}

function home() {
  clearRide();
  $('trip').value = '';
  inputChanged();
  if (googleReady) showMap(homeMap, true);
}

function newSession(kind, id = '') {
  clearRide(id);
  const s = {
    kind,
    id,
    controller: new AbortController(),
    errors: 0,
    started: false,
    photo: '',
    updateRoute: rideHistory()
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
$('otp').onclick = () => {
  session.reveal = !session.reveal;
  updateOTP(session)
};

const copyLabels = {pickup: 'Pickup address', drop: 'Drop-off address', code: 'Trip ID'};
const copyButtons = document.querySelectorAll('[data-copy]');
for (const button of copyButtons) {
  const field = button.dataset.copy;
  button.title = button.getAttribute('aria-label');
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText($(field).textContent);
      toast(copyLabels[field] + ' copied.');
    } catch {
      const range = document.createRange();
      range.selectNodeContents($(field));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      toast('Select Copy to copy the highlighted text.');
    }
  };
}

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
  if (!s?.trip || s.kind !== 'live' || s.trip.terminal) return;
  const secs = Math.floor((Date.now() - s.received) / 1000);
  if (!$('arrival').hidden && secs < 15) {
    if ($('updated').textContent) put('updated', '');
    return;
  }
  put('updated', secs < 5 ? 'Updated just now' : secs < 60 ? 'Updated ' + secs + 's ago' : 'Updated ' + Math.floor(secs / 60) + 'm ago');
}
setInterval(() => clock(session), 1000);

function updateJourney(s) {
  const {phase, terminal, droppedAt} = s.trip;
  const live = s.kind === 'live';
  const completed = phase === 'done';
  $('state').classList.toggle('live', live && !terminal);
  $('state').classList.toggle('completed', live && completed);
  put('state', !live ? 'Snapshot' : completed ? 'Completed' : terminal ? 'Cancelled' : 'Live tracking');
  if (live && completed) $('state').insertAdjacentHTML('afterbegin', icon('check-circle'));

  if (droppedAt) {
    const time = document.createElement('strong');
    time.textContent = droppedAt.time;
    $('phase').replaceChildren('Dropped at ', time);
  } else if ($('phase').textContent !== titles[phase]) {
    put('phase', titles[phase]);
  }
  if (terminal) put('updated', droppedAt?.date || '');
  else if (!live) put('updated', 'Saved position · No live updates');
}

function updateEstimate(s) {
  const {eta, phase} = s.trip;
  const time = Number.isFinite(eta) && !s.errors ? eta + ' min' : '';
  const arrival = time && s.kind === 'live' ? arrivalTime(s.received, eta) : '';
  $('arrival').hidden = !arrival;
  put('arrivalLabel', phase === 'pickup' ? 'Est. pickup' : 'Est. drop-off');
  put('arrivalTime', arrival);
  clock(s);
  const distance = s.errors ? '' : distanceLabel(remainingMetres(s.trip));
  $('estimate').hidden = !time && !distance;
  if ($('eta').textContent !== time) put('eta', time);
  put('distance', distance);
  $('source').hidden = !time || !!distance;
  const leg = phase === 'pickup' ? 'pickup' : 'drop-off';
  $('estimate').title = [
    time && 'Rapido ETA to ' + leg,
    distance && 'Estimated distance to ' + leg + ' along the Rapido route'
  ].filter(Boolean).join(' · ');
}

function mapStatus(message, action = '') {
  $('mapStatus').hidden = !message;
  put('mapMessage', message);
  $('mapAction').hidden = !action;
  put('mapAction', action);
  $('gmap').hidden = !!message;
  document.querySelector('.controls').hidden = !!message;
}

function mapsFailure() {
  mapsBroken = true;
  googleReady = false;
  if (document.body.classList.contains('full')) $('expand').click();
  mapStatus('Google Maps couldn’t load. Check your connection or browser key.', 'Reload map');
}
window.addEventListener('mapsfailed', mapsFailure);
$('mapAction').onclick = () => {
  if (key) return location.reload();
  dialog();
  $('settings').open = true;
  $('keyForm').querySelector('input').focus();
};
async function enableGoogle() {
  if (!key) return mapStatus('Set up Google Maps to see the map.', 'Map settings');
  mapStatus('Loading Google Maps…');
  // Offer a retry without discarding a late Maps callback on slow connections.
  const slow = setTimeout(() => mapStatus('Google Maps is taking longer than usual.', 'Reload map'), 14000);
  try {
    await loadGoogle(key);
    if (mapsBroken) return;
    googleReady = true;
    mapStatus('');
    showMap(session?.trip || homeMap, true);
    if (session?.trip) completedRoute(session);
  } catch {
    mapsFailure();
  } finally {
    clearTimeout(slow);
  }
}

async function completedRoute(s) {
  const trip = s.trip;
  if (trip.phase !== 'done') return;
  const url = directionsURL(trip);
  $('routeSummary').hidden = false;
  $('directions').hidden = !url;
  if (url) $('directions').href = url;
  put('routeNote', trip.routeLabel || 'Full route unavailable');
  if (!url || trip.path.length || !googleReady || s.kind !== 'live') return;

  put('routeNote', 'Finding a route…');
  // Keep the directions link usable while a slow Maps response is in flight.
  const slow = setTimeout(() => {
    if (session === s) put('routeNote', 'Route is taking longer than usual.');
  }, 12000);
  const path = await estimateRoute(trip).catch(() => []);
  clearTimeout(slow);
  if (session !== s) return;
  if (!googleReady || !path.length) return put('routeNote', 'Full route unavailable');
  put('routeNote', 'Estimated Google Maps route');
  s.trip = {...trip, path};
  showMap(s.trip);
}

function render(s, trip) {
  const first = !s.trip,
    live = s.kind === 'live';
  if (s.trip?.phase !== trip.phase || s.trip?.otp !== trip.otp) s.reveal = false;
  if (trip.phase === 'ride' || trip.terminal) s.started = true;
  if (s.started) trip.otp = '';
  trip = s.updateRoute(trip);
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
    $('trip').value = '';
    if (!$('modal').open) $('back').focus({
      preventScroll: true
    });
  }
  $('warning').hidden = true;
  updateJourney(s);
  put('name', trip.name || 'Rapido captain');
  $('serviceIcon').innerHTML = icon(trip.vehicleIcon);
  put('service', trip.service);
  put('rating', trip.rating);
  $('rating').hidden = !trip.rating;
  if (trip.rating) $('rating').insertAdjacentHTML('afterbegin', icon('star'));
  put('plate', trip.number);
  $('plate').hidden = !trip.number;
  avatar(s);
  $('call').hidden = !live || !trip.phone || trip.terminal;
  if (!$('call').hidden) $('call').href = 'tel:' + trip.phone;
  else $('call').removeAttribute('href');
  put('pickup', trip.from || 'Address unavailable');
  put('drop', trip.to || 'Address unavailable');
  put('fareLabel', trip.phase === 'done' ? 'Fare' : 'Est. fare');
  put('fare', trip.fare ? '₹' + trip.fare.replace(/^₹\s*/, '') : '—');
  put('payment', /^upi$/i.test(trip.payment) ? 'UPI' : trip.payment.replace(/_/g, ' ') || '—');
  // Keep the private tracking token out of the always-visible summary.
  $('tripCode').hidden = !trip.code;
  put('code', trip.code);
  const values = {pickup: trip.from, drop: trip.to, code: trip.code};
  for (const button of copyButtons) button.hidden = !values[button.dataset.copy];
  updateOTP(s);
  drawWidgets(s);
  if (googleReady) showMap(trip, first);
  completedRoute(s);
  updateEstimate(s);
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
    updateEstimate(s);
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
function trackInput() {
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
}
$('search').onsubmit = e => {
  e.preventDefault();
  trackInput();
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
    key ? 'Rapido provides live routes and ETA. If a completed route is missing, Google Maps may estimate it using the pickup and destination.' :
    'Enter a restricted Maps JavaScript API browser key. Usage charges may apply.');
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
function openLink() {
  const id = new URLSearchParams(location.hash.slice(1)).get('id') || new URLSearchParams(location.search).get('id');
  if (!id) return home();
  if (session?.id === id) return;
  if (session) home();
  $('trip').value = id;
  inputChanged();
  trackInput();
}
window.addEventListener('hashchange', openLink);
openLink();
enableGoogle();
