/**
 * Remove anything the browser cached for the signed-in user. Called on
 * logout so a shared shop device keeps no shop data behind.
 */
export function clearClientCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: 'CLEAR_USER_CACHE' });
  } catch {
    // ignore: no service worker
  }
  if ('caches' in window) {
    window.caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => window.caches.delete(key))))
      .catch(() => {});
  }
}
