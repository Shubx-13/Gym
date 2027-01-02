/* ==========================================================================
   GYM 2027 — Offline Service Worker (v7 · True 4K Cache Bust)
   ========================================================================== */

const SHELL_CACHE = "gym2027-shell-v7";
const MEDIA_CACHE = "gym2027-media-v7";
const VALID = new Set([SHELL_CACHE, MEDIA_CACHE]);

const SHELL_RE = /\.(html|css|js|json|webmanifest)$/i;
const MEDIA_RE = /\.(jpe?g|webp|png|mp3|ico|woff2?)$/i;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("gym2027-") && !VALID.has(k)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function makeRangeResponse(request, fullResponse, pathname) {
  const hdr = request.headers.get("range") || "";
  const m = /^bytes=(\d*)-(\d*)$/i.exec(hdr.trim());
  if (!m) return fullResponse;
  const buf = await fullResponse.arrayBuffer();
  const total = buf.byteLength;
  let start = m[1] === "" ? Math.max(0, total - Number(m[2] || 0)) : Number(m[1]);
  let end = m[2] === "" || m[1] === "" ? total - 1 : Math.min(total - 1, Number(m[2]));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  const chunk = buf.slice(start, end + 1);
  const ct = fullResponse.headers.get("Content-Type") || (pathname.endsWith(".mp3") ? "audio/mpeg" : "application/octet-stream");
  return new Response(chunk, {
    status: 206,
    headers: {
      "Content-Type": ct,
      "Content-Range": `bytes ${start}-${end}/${total}`,
      "Content-Length": String(chunk.byteLength),
      "Accept-Ranges": "bytes"
    }
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (MEDIA_RE.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const cached = await cache.match(req);
      if (cached) {
        if (req.headers.has("range")) {
          try { return await makeRangeResponse(req, cached.clone(), url.pathname); } catch { return fetch(req); }
        }
        return cached;
      }
      if (req.headers.has("range")) return fetch(req);
      try {
        const res = await fetch(req);
        if (res.ok && res.status === 200) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch {
        const fallback = await cache.match(req, { ignoreSearch: true });
        return fallback || new Response("", { status: 503 });
      }
    })());
    return;
  }

  if (SHELL_RE.test(url.pathname) || url.pathname.endsWith("/")) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const res = await fetch(req);
        if (res.ok && res.status === 200) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === "navigate") return (await cache.match("./index.html")) || (await cache.match("./"));
        return new Response("Offline", { status: 503 });
      }
    })());
  }
});
