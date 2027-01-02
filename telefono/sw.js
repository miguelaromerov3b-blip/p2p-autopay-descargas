// Para que el ícono abra aunque la red falle un momento. Siempre intenta primero la
// versión publicada; nunca guarda datos de la PC (van a otro dominio y no pasan por aquí).
const CAJA = "telefono-1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c.startsWith("telefono-") && c !== CAJA) await caches.delete(c);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA);
    try {
      const r = await fetch(e.request);
      if (r.ok) caja.put(e.request, r.clone());
      return r;
    } catch (err) {
      const vieja = await caja.match(e.request);
      if (vieja) return vieja;
      throw err;
    }
  })());
});
