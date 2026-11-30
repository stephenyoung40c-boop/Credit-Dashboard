// Offline support: the dashboard opens with the last data it loaded.
// Pages: network first, cached copy when offline. Build assets: cache first.
const CACHE = 'credits-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', e => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return

  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) }
        return res
      }))
    )
    return
  }

  if (req.mode === 'navigate' && url.pathname === '/dashboard') {
    e.respondWith(
      fetch(req).then(res => {
        // Only keep real dashboard pages, never a sign-in redirect.
        if (res.ok && !res.redirected) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('/dashboard', copy)) }
        return res
      }).catch(() => caches.match('/dashboard').then(hit => hit || Response.error()))
    )
  }
})
