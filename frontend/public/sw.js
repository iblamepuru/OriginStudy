// Only immutable application assets and the public practice pages are cached.
// Never intercept profile data, API calls, recognition models, or uploads.
const nameOfCache = "originstudy-practice-BUILD_ID";
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(nameOfCache);
      const shell = await fetch("/index.html", { cache: "reload" });
      if (!shell.ok) throw Error("Could not install offline revision");
      const html = await shell.clone().text();
      const urls = [...html.matchAll(/(?:src|href)="(\/assets\/[A-Za-z0-9._-]+\.(?:css|js))"/g)].map(
        (match) => match[1],
      );
      if (!urls.length) throw Error("Missing lab shell");
      await cache.addAll([...new Set(urls), "/revision.html", "/mark.svg"]);
      await cache.put("/index.html", shell);
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (
          (name.startsWith("originstudy-practice-") || name === "originstudy-revision-v1") &&
          name !== nameOfCache
        )
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request,
    u = new URL(request.url);
  if (request.method !== "GET" || u.origin !== location.origin) return;
  if (request.mode === "navigate" && ["/", "/index.html", "/revision.html"].includes(u.pathname)) {
    const fallback = u.searchParams.get("practice") === "lab" ? "/index.html" : "/revision.html";
    // HTML can have a fresh HTTP cache entry even after the API has gone away.
    event.respondWith(
      fetch(request, { cache: "no-store" }).catch(async () => (await caches.open(nameOfCache)).match(fallback)),
    );
  } else if (u.pathname.startsWith("/assets/") || u.pathname === "/mark.svg") {
    event.respondWith((async () => (await (await caches.open(nameOfCache)).match(request)) || fetch(request))());
  }
});
