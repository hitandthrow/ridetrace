import {
  metres,
  motion
} from './trip.js';
import {
  $,
  icon,
  label,
  toast
} from './ui.js';
const cityCenter = {lat: 28.6328, lng: 77.2197};
const canvas = $('gmap');
let gm, gShapes = [], current, following = false,
  animated, lastPoint, myLocation, locationVersion = 0;
let lastFocus = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width:960px)');
const pin = (type, html) => '<div class="pin ' + type + '">' + html + '</div>';
function googleStyles() {
  const dark = document.documentElement.classList.contains('dark');
  const styles = [
    ['all', 'geometry', '#f1ebef', '#292435'],
    ['all', 'labels.text.fill', '#71667c', '#cbbcd9'],
    ['all', 'labels.text.stroke', '#ffffff', '#292435'],
    ['road', 'geometry', '#ffffff', '#473e56'],
    ['road.arterial', 'geometry.stroke', '#e9dfe9', '#5a506a'],
    ['road.highway', 'geometry.fill', '#fcf7fc', '#59476c'],
    ['road.highway', 'geometry.stroke', '#e4d5e7', '#705a7f'],
    ['water', 'geometry', '#b4daf4', '#203d54'],
    ['poi.park', 'geometry', '#c8e5d8', '#224539']
  ].map(([featureType, elementType, light, night]) => ({
    featureType,
    elementType,
    stylers: [{
      color: dark ? night : light
    }]
  }));
  const hidden = [
    ['poi', 'labels'], ['transit', 'labels'], ['road', 'labels.icon'],
    ['road.local', 'labels'], ['administrative.land_parcel', 'labels']
  ];
  return [...styles, ...hidden.map(([featureType, elementType]) => ({
    featureType, elementType, stylers: [{ visibility: 'off' }]
  }))];
}
export function themeMap() {
  gm?.setOptions({
    styles: googleStyles()
  });
}

function viewport() {
  const {width, height} = canvas.getBoundingClientRect();
  const left = mobile.matches || document.body.classList.contains('full') ? 0 : $('sheet').getBoundingClientRect().right;
  return {width, height, left};
}

function focus(pos, zoom) {
  // Offset the center by half the sheet width in Google world pixels.
  const {left} = viewport();
  gm.moveCamera({
    center: {lat: pos.lat, lng: pos.lng - left * 180 / (256 * 2 ** zoom)},
    zoom
  });
}

function setFollowing(on) {
  following = on;
  $('follow').setAttribute('aria-pressed', String(on));
}

function unfollow() {
  setFollowing(false)
}
canvas.addEventListener('wheel', unfollow, {passive: true});
canvas.addEventListener('touchstart', e => {
  if (e.touches.length > 1) unfollow();
}, {passive: true});

function fit() {
  if (!current || !gm) return;
  const {width, height, left} = viewport();
  if (!height || !width) return;
  const phone = mobile.matches;
  const short = phone && height < 378;
  const full = document.body.classList.contains('full');
  document.querySelector('.atlas').classList.toggle('short', short);
  if (current.home) {
    const scale = Math.min((width - left) / 1200, height / 1190);
    focus(cityCenter, Math.round(Math.min(15, Math.max(13, 15 + Math.log2(scale)))));
    return;
  }
  const pts = [current.pickup, current.drop, current.pos, ...current.path].filter(Boolean);
  if (!pts.length) return focus({lat: 21.5, lng: 79}, 5);
  const bounds = new google.maps.LatLngBounds();
  for (const p of pts) bounds.extend(p);
  if (bounds.getNorthEast().equals(bounds.getSouthWest())) return focus(pts[0], 16);
  const vertical = Math.max(0, Math.floor((height - 64) / 2));
  const side = Math.min(phone ? 65 : 78, Math.max(0, Math.floor((width - left - 100) / 2)));
  gm.fitBounds(bounds, {
    top: Math.min(vertical, full ? 78 : short ? 94 : 129),
    bottom: Math.min(vertical, full ? 80 : short ? 95 : 106),
    left: Math.round(left) + side,
    right: side + (phone ? 26 : 38)
  });
}

function resize() {
  if (!gm) return;
  if (following && lastPoint) focus(lastPoint, 16);
  else fit();
}
new ResizeObserver(resize).observe(document.querySelector('.atlas'));

function addPin(pos, type, content) {
  const html = pin(type, content);
  const high = type === 'driver' || type === 'user';
  const marker = new google.maps.OverlayView();
  const node = document.createElement('div');
  node.style.cssText = 'position:absolute;pointer-events:none;z-index:' + (high ? 20 : 5);
  node.innerHTML = html;
  marker.onAdd = () => marker.getPanes().overlayMouseTarget.append(node);
  marker.draw = () => {
    const p = marker.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(pos));
    if (p) node.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
  };
  marker.onRemove = () => node.remove();
  marker.setMap(gm);
  gShapes.push(marker);
  return p => {
    pos = p;
    if (marker.getPanes()) marker.draw()
  };
}

function line(path, color, weight) {
  if (!path || path.length < 2) return;
  gShapes.push(new google.maps.Polyline({
    map: gm,
    path,
    strokeColor: color,
    strokeWeight: weight,
    clickable: false,
    zIndex: 20 - weight
  }));
}

function render() {
  cancelAnimationFrame(animated);
  gShapes.forEach(shape => shape.setMap(null));
  gShapes = [];
  const {
    pickup,
    drop,
    pos,
    mode,
    path
  } = current;
  line(path, '#ffffff', 11);
  line(path, '#7950ad', 6.5);
  if (current.home) addPin(cityCenter, 'city', '<div>' + icon('heart') + '</div><span>Delhi</span>');
  const completed = current.phase === 'done';
  const pickupAbove = completed && pickup && drop && pickup.lat > drop.lat;
  if (pickup) addPin(pickup, pickupAbove ? 'pickup' : 'pickup below', '<div></div><span>Pickup</span>');
  if (drop) addPin(drop, pickupAbove ? 'drop below' : 'drop', '<div></div><span>' + (completed ? 'Destination' : 'Drop-off') + '</span>');
  if (myLocation) addPin(myLocation, 'user', '<div></div>');
  if (!pos) {
    lastPoint = null;
    unfollow();
    return
  }
  const start = lastPoint || pos;
  const change = addPin(start, 'driver', '<div>' + icon(({
    car: 'car',
    auto: 'bus-front',
    bike: 'motorbike'
  })[mode] || 'navigation') + '</div>');
  const distance = metres(start, pos);
  const duration = reduced.matches || distance < 1 || distance > 800 ? 0 : 2300;
  const interpolate = motion(start, pos, path);
  const begin = performance.now();

  function move(now) {
    const k = duration ? Math.min(1, (now - begin) / duration) : 1;
    const t = k * k * (3 - 2 * k);
    lastPoint = interpolate(t);
    change(lastPoint);
    if (following && (k === 1 || now - lastFocus > 80)) {
      lastFocus = now;
      focus(lastPoint, 16);
    }
    if (k < 1) animated = requestAnimationFrame(move);
  }
  move(begin);
}
export function showMap(trip, reset = false) {
  const frame = reset || !gm || current?.phase !== trip.phase || (!current?.pos && trip.pos) ||
    (trip.phase === 'done' && current?.path !== trip.path);
  if (!gm) {
    gm = new google.maps.Map(canvas, {
      center: trip.pos || trip.pickup || trip.drop || cityCenter,
      zoom: 14,
      disableDefaultUI: true,
      clickableIcons: false,
      gestureHandling: 'greedy',
      styles: googleStyles()
    });
    gm.addListener('dragstart', unfollow);
  }
  if (trip.phase === 'done' && !reset) unfollow();
  if (reset) {
    locationVersion++;
    myLocation = null;
    lastPoint = null;
    unfollow()
  }
  current = trip;
  $('follow').hidden = !trip.pos;
  $('fit').title = trip.home ? 'Center map' : 'Fit route';
  $('fit').setAttribute('aria-label', $('fit').title);
  if (frame && !following) fit();
  render();
}
$('fit').onclick = () => {
  unfollow();
  fit()
};
$('follow').onclick = () => {
  setFollowing(!following);
  if (following) focus(lastPoint, 16);
  else fit();
};
for (const [id, step] of [
    ['plus', 1],
    ['minus', -1]
  ]) $(id).onclick = () => {
  unfollow();
  gm.setZoom(gm.getZoom() + step);
};
$('locate').onclick = () => {
  if (!navigator.geolocation) return toast('Location is unavailable in this browser.');
  const version = ++locationVersion;
  navigator.geolocation.getCurrentPosition(({
    coords
  }) => {
    if (locationVersion !== version) return;
    myLocation = {
      lat: coords.latitude,
      lng: coords.longitude
    };
    unfollow();

    render();
    focus(myLocation, 16);
  }, () => toast('Couldn’t get your position. Check location permission.'), {
    timeout: 10000,
    maximumAge: 20000
  });
};
$('expand').onclick = () => {
  const on = document.body.classList.toggle('full');
  label('expand', on ? 'shrink' : 'expand', on ? 'Exit full screen' : 'Full screen map');
  requestAnimationFrame(resize);
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.body.classList.contains('full')) $('expand').click();
});
