import {
  motion
} from './trip.js';
import {
  $,
  icon,
  label,
  toast
} from './ui.js';
// The local Delhi illustration spans four by three Web Mercator tiles at zoom 13.
function geo(x, y) {
  const col = 5851 + x / 1024, row = 3414 + y / 1024;
  return {
    lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * row / 8192))) * 180 / Math.PI,
    lng: col * 360 / 8192 - 180
  };
}
const cityCenter = {lat: 28.6328, lng: 77.2197};
const landmarks = [
  [2098, 1304, 'Paharganj'], [2567, 1726, 'Mandi House'],
  [2413, 838, 'Old Delhi'], [1515, 998, 'Karol Bagh'],
  [2202, 2048, 'Central Vista'], [2795, 830, 'Red Fort', 'landmark'],
  [2042, 818, 'Sadar Bazar'], [1657, 1687, 'Mandir Marg', 'road'],
  [2219, 1767, 'Janpath', 'road', 14], [2415, 788, 'Delhi Junction', 'train-front', 14.5],
  [2648, 1078, 'Jama Masjid', 'landmark', 13.6], [2761, 1782, 'Supreme Court', 'landmark', 14.4],
  [2871, 1980, 'Pragati Maidan', 'train-front'], [2392, 1517, 'Shivaji Bridge', 'train-front', 14.5],
  [2034, 1638, 'Shivaji Stadium', 'train-front', 14.4], [1865, 2030, 'Raisina Hill'],
  [1384, 1351, 'Rajendra Nagar'], [1427, 739, 'Sarai Rohilla', 'train-front', 14],
  [3018, 2698, 'Nizamuddin', 'train-front'], [3355, 1787, 'Yamuna Bank', 'train-front']
];

const canvas = $('map'),
  googleCanvas = $('gmap');
const map = L.map(canvas, {
  zoomControl: false,
  zoomSnap: 0,
  zoomDelta: .6,
  attributionControl: false,
  zoomAnimation: false,
  minZoom: 3,
  maxZoom: 19
});
L.control.attribution({
  prefix: false
}).addTo(map);
const osm = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>';
const city = L.imageOverlay('assets/delhi.webp', [geo(0, 0), geo(4096, 3072)], {
  attribution: '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a> · ' + osm
});
const streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: osm
});
const places = L.layerGroup(),
  drawing = L.layerGroup().addTo(map);
let gm, gShapes = [],
  engine = '',
  current, following = false,
  animated, lastPoint, myLocation, locationVersion = 0;
let lastFocus = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = matchMedia('(max-width:960px)');
const pin = (type, html) => '<div class="pin ' + type + '">' + html + '</div>';
const divIcon = html => L.divIcon({
  html,
  className: 'overlay',
  iconSize: [0, 0],
  iconAnchor: [0, 0]
});

function landmarksAtZoom() {
  places.clearLayers();
  if (engine !== 'city') return;
  const zoom = map.getZoom();
  for (const [x, y, name, type = 'area', minZoom = 12.7] of landmarks) {
    if (zoom < minZoom) continue;
    const symbol = ['road', 'area'].includes(type) ? '' : icon(type);
    const html = '<div class="landmark ' + type + '"><div>' + symbol + name + '</div></div>';
    L.marker(geo(x, y), {
      icon: divIcon(html),
      interactive: false,
      keyboard: false,
      zIndexOffset: -2000
    }).addTo(places);
  }
}
map.on('zoomend', landmarksAtZoom);
// Keep partial labels out from under the sheet and switch to regular street
// tiles when the user pans or zooms beyond the local illustration.
function updateCityBase() {
  if (engine !== 'city' || !map.getZoom()) return;
  const local = city.getBounds().contains(map.getBounds()) && map.getZoom() <= 15.6;
  if (local && !map.hasLayer(city)) {
    map.removeLayer(streets);
    city.addTo(map);
    places.addTo(map);
    landmarksAtZoom();
  } else if (!local && map.hasLayer(city)) {
    map.removeLayer(city);
    map.removeLayer(places);
    streets.addTo(map);
  }
  if (!local) return;
  const {
    left,
    width,
    height
  } = viewport();
  const center = map.latLngToContainerPoint(cityCenter);
  places.eachLayer(marker => {
    const p = map.latLngToContainerPoint(marker.getLatLng());
    const half = marker.getElement()?.firstElementChild?.firstElementChild?.offsetWidth / 2 || 52;
    const behindPin = Math.abs(p.x - center.x) < half + 48 && p.y > center.y - 42 && p.y < center.y + 78;
    const covered = behindPin || p.x < left + half + 6 || p.x > width - half - 6 || p.y > height - 41 || p.y < 13 ||
      (mobile.matches && p.y < 70) || (p.x > width - 95 - half && (p.y < 80 || p.y > height - 330));
    marker.setOpacity(covered ? 0 : 1);
  });
}
map.on('moveend', updateCityBase);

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

function setupEngine(next) {
  if (engine === next) return;
  engine = '';
  canvas.hidden = next === 'google';
  googleCanvas.hidden = !canvas.hidden;
  for (const l of [city, streets, places]) map.removeLayer(l);
  engine = next;
  if (engine === 'google') {
    if (!gm) {
      gm = new google.maps.Map(googleCanvas, {
        center: current.pos || current.pickup || current.drop || cityCenter,
        zoom: 14,
        disableDefaultUI: true,
        clickableIcons: false,
        gestureHandling: 'greedy',
        styles: googleStyles()
      });
      gm.addListener('dragstart', unfollow);
    }
    return;
  }
  map.invalidateSize({
    pan: false
  });
  if (engine === 'city') {
    city.addTo(map);
    places.addTo(map);
    landmarksAtZoom();
  } else if (engine === 'streets') streets.addTo(map);
}

function pan(center, zoom) {
  if (engine === 'google') gm.moveCamera({
    center: {
      lat: center.lat,
      lng: center.lng
    },
    zoom: zoom ?? gm.getZoom()
  });
  else map.setView(center, zoom ?? map.getZoom(), {
    animate: false
  });
}

function viewport() {
  const {
    width,
    height
  } = (engine === 'google' ? googleCanvas : canvas).getBoundingClientRect();
  const left = mobile.matches || document.body.classList.contains('full') ? 0 : $('sheet').getBoundingClientRect().right;
  return {
    width,
    height,
    left
  };
}

function focus(pos, zoom) {
  const {
    left
  } = viewport();
  const p = map.project(pos, zoom);
  pan(map.unproject(p.subtract([left / 2, 0]), zoom), zoom);
}

function setFollowing(on) {
  following = on;
  $('follow').setAttribute('aria-pressed', String(on));
}

function unfollow() {
  setFollowing(false)
}
map.on('dragstart', unfollow);
for (const el of [canvas, googleCanvas]) {
  el.addEventListener('wheel', unfollow, {
    passive: true
  });
  el.addEventListener('touchstart', e => {
    if (e.touches.length > 1) unfollow()
  }, {
    passive: true
  });
}

function fit() {
  if (!current || !engine) return;
  if (current.home) {
    const {width, height, left} = viewport();
    document.querySelector('.atlas').classList.toggle('short', height < 378 && mobile.matches);
    const scale = Math.min((width - left) / 1200, height / 1190);
    const zoom = Math.min(15, Math.max(13, 15 + Math.log2(scale)));
    focus(cityCenter, engine === 'google' ? Math.round(zoom) : zoom);
    updateCityBase();
    return;
  }
  const pts = [current.pickup, current.drop, current.pos, ...current.path].filter(Boolean);
  if (!pts.length) {
    pan({
      lat: 21.5,
      lng: 79
    }, 5);
    return;
  }
  const {
    width,
    height,
    left
  } = viewport();
  const box = L.latLngBounds(pts);
  const a = map.project(box.getNorthWest(), 0),
    b = map.project(box.getSouthEast(), 0);
  const phone = mobile.matches;
  const spaceX = width - left;
  const short=phone && height<378;
  const full=document.body.classList.contains('full');
  const top = full ? 78 : phone ? (short ? 94 : 127) : 129;
  const bottom = full ? 80 : phone ? (short ? 95 : 106) : 105;
  document.querySelector('.atlas').classList.toggle('short',short);

  const availableWidth = Math.max(75, spaceX - (phone ? (short ? 151 : 156) : 190));
  const availableHeight = Math.max(86, height - top - bottom);
  const scale = Math.min(availableWidth / (b.x - a.x), availableHeight / (b.y - a.y));
  let z = Math.min(16.5, Math.max(3, Math.log2(scale)));
  if (engine === 'google') z = Math.floor(z);
  const projected = a.add(b).multiplyBy(2 ** (z - 1));
  const center = map.unproject(projected.subtract([(left - (phone ? 26 : 38)) / 2, (top - bottom) / 2]), z);
  pan(center, z);
}

function resize() {
  if (!engine) return;
  if (engine !== 'google') map.invalidateSize({
    pan: false
  });
  if (following && lastPoint) focus(lastPoint, 16);
  else fit();
}
new ResizeObserver(resize).observe(document.querySelector('.atlas'));

function addPin(pos, type, content) {
  const html = pin(type, content);
  const high = type === 'driver' || type === 'user';
  if (engine === 'google') {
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
  const marker = L.marker(pos, {
    icon: divIcon(html),
    keyboard: false,
    interactive: false,
    zIndexOffset: high ? 1000 : 0
  }).addTo(drawing);
  return p => marker.setLatLng(p);
}

function line(path, color, weight) {
  if (!path || path.length < 2) return;
  if (engine === 'google') gShapes.push(new google.maps.Polyline({
    map: gm,
    path,
    strokeColor: color,
    strokeWeight: weight,
    clickable: false,
    zIndex: 20 - weight
  }));
  else L.polyline(path, {
    color,
    weight,
    interactive: false,
    smoothFactor: 0
  }).addTo(drawing);
}

function render() {
  cancelAnimationFrame(animated);
  drawing.clearLayers();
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
  if (pickup) addPin(pickup, 'pickup', '<div></div><span>Pickup</span>');
  if (drop) addPin(drop, 'drop', '<div></div><span>Drop-off</span>');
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
  const distance = L.latLng(start).distanceTo(pos);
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
export function showMap(trip, kind, reset = false) {
  const next = ['google', 'city'].includes(kind) ? kind : 'streets';
  const frame = reset || engine !== next || current?.phase !== trip.phase || (!current?.pos && trip.pos);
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
  setupEngine(next);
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
  if (engine === 'google') gm.setZoom(gm.getZoom() + step);
  else map.setZoom(map.getZoom() + step);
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
