'use client';

import { useEffect } from 'react';

/**
 * ClientAuthSync
 * Ensures authentication persists across Android APK kills, WebView process restarts,
 * and mobile background clearing. Automatically attaches the persistent token to /api/ calls
 * and keeps cookie sessions synchronized.
 */
export default function ClientAuthSync() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let syncInFlight = false;
    let lastSyncAt = 0;

    // 1. Monkey-patch window.fetch to automatically include Bearer token for /api/ calls
    if (!window.__attendanceFetchPatched) {
      window.__attendanceFetchPatched = true;
      const originalFetch = window.fetch;

      window.fetch = async function (input, init = {}) {
        try {
          const token = localStorage.getItem('attendance_token');
          let url = '';
          if (typeof input === 'string') {
            url = input;
          } else if (input && typeof input.url === 'string') {
            url = input.url;
          }

          // Attach token to /api/ endpoints (relative or same-origin)
          if (token && (url.startsWith('/api/') || url.startsWith('api/') || url.includes('/api/'))) {
            let currentHeaders = {};
            if (init.headers) {
              if (init.headers instanceof Headers) {
                if (!init.headers.has('Authorization')) {
                  init.headers.set('Authorization', `Bearer ${token}`);
                }
                return originalFetch.apply(this, [input, init]);
              } else if (Array.isArray(init.headers)) {
                currentHeaders = Object.fromEntries(init.headers);
              } else {
                currentHeaders = { ...init.headers };
              }
            } else if (input instanceof Request && input.headers) {
              const reqHeaders = new Headers(input.headers);
              if (!reqHeaders.has('Authorization')) {
                reqHeaders.set('Authorization', `Bearer ${token}`);
              }
              init = { ...init, headers: reqHeaders };
              return originalFetch.apply(this, [input, init]);
            }

            if (!currentHeaders['Authorization'] && !currentHeaders['authorization']) {
              currentHeaders['Authorization'] = `Bearer ${token}`;
            }
            init = { ...init, headers: currentHeaders };
          }
        } catch {
          // localStorage error handling in restricted environments
        }

        return originalFetch.apply(this, [input, init]);
      };
    }

    // 2. Silent re-hydration on app foreground/focus (e.g. returning from Android background)
    const handleAppResume = () => {
      if (document.visibilityState !== 'visible' || syncInFlight || Date.now() - lastSyncAt < 1000) {
        return;
      }

      let token;
      try {
        token = localStorage.getItem('attendance_token');
      } catch {
        return;
      }

      if (!token) return;

      syncInFlight = true;
      lastSyncAt = Date.now();
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
        .then((response) => {
          if (response.status === 401) {
            try {
              localStorage.removeItem('attendance_token');
              localStorage.removeItem('attendance_user');
            } catch (error) {
              console.warn('Unable to clear expired authentication data.', error);
            }
            if (window.location.pathname !== '/login') window.location.assign('/login');
          } else if (!response.ok) {
            console.warn(`Authentication sync failed with HTTP ${response.status}.`);
          }
        })
        .catch((error) => {
          console.warn('Authentication sync request could not reach the server.', error);
        })
        .finally(() => {
          syncInFlight = false;
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') handleAppResume();
    };

    window.addEventListener('focus', handleAppResume);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleAppResume);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return null;
}
