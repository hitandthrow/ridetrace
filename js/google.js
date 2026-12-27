let loading;

export function loadGoogle(key) {
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(reject, 14000);
    window.rideMapsReady = () => {
      clearTimeout(timeout);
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

