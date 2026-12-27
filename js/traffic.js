// One origin and one destination. Never request geometry from Google.
export function trafficLeg(trip) {
  const target = trip.phase === 'pickup' ? trip.pickup : trip.phase === 'ride' ? trip.drop : null;
  if (!trip.pos || !target || trip.terminal) return null;
  const travelMode = trip.mode === 'bike' ? 'TWO_WHEELER' : 'DRIVING';
  return {
    key: [trip.phase, target.lat, target.lng, travelMode].join('|'),
    request: {
      origins: [trip.pos],
      destinations: [target],
      travelMode,
      routingPreference: 'TRAFFIC_AWARE',
      fields: ['durationMillis', 'condition', 'fallbackInfo']
    }
  };
}

export async function trafficMinutes(request) {
  const {RouteMatrix} = await google.maps.importLibrary('routes');
  const {matrix} = await RouteMatrix.computeRouteMatrix(request);
  const item = matrix?.rows?.[0]?.items?.[0];
  if (item?.condition !== 'ROUTE_EXISTS' || item.fallbackInfo ||
      !Number.isFinite(item.durationMillis) || item.durationMillis < 0) return null;
  return Math.ceil(item.durationMillis / 60000);
}

// Called with fresh Rapido positions. A change of leg invalidates in-flight results.
export function refreshTraffic(session, onChange, compute = trafficMinutes, now = Date.now()) {
  const leg = session.engine === 'google' && !session.errors ? trafficLeg(session.trip) : null;
  if (!leg) {
    session.traffic = null;
    return;
  }
  const previous = session.traffic;
  const sameLeg = previous?.key === leg.key;
  if (sameLeg && now - previous.requestedAt < 60000) return;
  const state = {
    key: leg.key, requestedAt: now,
    minutes: sameLeg && now - previous.requestedAt < 75000 ? previous.minutes : null
  };
  session.traffic = state;
  let timeout;
  const limit = new Promise(resolve => {
    timeout = setTimeout(() => resolve(null), 12000);
  });
  return Promise.race([compute(leg.request), limit]).catch(() => null).then(minutes => {
    clearTimeout(timeout);
    if (session.traffic !== state || session.controller.signal.aborted) return;
    state.minutes = minutes;
    onChange();
  });
}
