let loading;

export function loadGoogle(key) {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    window.rideMapsReady = () => {
      resolve(google.maps);
    };
    window.gm_authFailure = () => {
      reject();
      window.dispatchEvent(new Event('mapsfailed'));
    };
    script.onerror = reject;
    script.async = true;
    script.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({
      key,
      callback: 'rideMapsReady',
      loading: 'async',
      v: 'weekly',
      auth_referrer_policy: 'origin'
    });
    document.head.append(script);
  });
  return loading;
}

// Only estimate a completed trip with missing geometry. ETA stays with Rapido.
export async function estimateRoute({pickup, drop}) {
  const {Route} = await google.maps.importLibrary('routes');
  const {routes} = await Route.computeRoutes({
    origin: pickup, destination: drop, travelMode: 'DRIVING', fields: ['path']
  });
  const path = routes[0]?.path;
  return path?.length >= 2 ? path.map(p => p.toJSON()) : [];
}
