/*
 * Budget Builder service worker — lets the installed app open offline.
 * Strategy: network first (so updated tax data and code show up right away),
 * falling back to the cached copy when offline.
 * Bump CACHE when the file list changes.
 */
const CACHE = 'budget-builder-v8';
const SHELL = [
    './',
    'index.html',
    'auth.html',
    'css/styles.css',
    'js/tax-data.js',
    'js/engine.js',
    'js/reminders.js',
    'js/charts.js',
    'js/app.js',
    'js/debt.js',
    'js/excel-export.js',
    'js/sync-config.js',
    'js/sync-core.js',
    'js/sync.js',
    'js/lock.js',
    'js/features.js',
    'manifest.webmanifest',
    'icons/icon.svg',
    'icons/icon-192.png',
    'icons/icon-512.png'
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const sameOrigin = url.origin === self.location.origin;
    // Pinned third-party libraries (Excel export, Microsoft sign-in); sign-in and OneDrive calls are never cached
    const isLibrary = url.hostname === 'cdn.jsdelivr.net' && (url.pathname.includes('/exceljs@') || url.pathname.includes('/@azure/msal-browser@'));
    if (!sameOrigin && !isLibrary) return;

    event.respondWith(
        fetch(req).then(res => {
            if (res && (res.ok || res.type === 'opaque')) {
                const copy = res.clone();
                caches.open(CACHE).then(cache => cache.put(req, copy));
            }
            return res;
        }).catch(() => caches.match(req, { ignoreSearch: sameOrigin }).then(cached => cached || caches.match('index.html')))
    );
});
