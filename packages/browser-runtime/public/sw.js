const base = new URL("./", self.location.href).pathname;
const previewRoot = `${base}preview/`;
const moduleRoot = `${base}rt/`;
const runtimePage = `${base}runtime.html`;
const sharePage = `${base}share.html`;
const pingPath = `${base}sw-ping`;
const ANSWER_TIMEOUT = 120_000;

const PRECACHE = self.__PRECACHE__;
const CACHE_PREFIX = "trails-playground-";
const cacheName = PRECACHE ? `${CACHE_PREFIX}${PRECACHE.version}` : null;
const hashed = new Set(PRECACHE ? PRECACHE.files.filter((f) => f.startsWith("assets/")) : []);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(CACHE_PREFIX) && key !== cacheName) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "sw:precache" && cacheName) {
    event.waitUntil(precache(event.data.except ?? []));
  } else if (event.data?.type === "sw:claim") {
    event.waitUntil(self.clients.claim());
  } else if (event.data?.type === "sw:isolate") {
    event.waitUntil(isolate(event.data.policy, event.ports[0]));
  } else if (event.data?.type === "sw:socket") {
    event.waitUntil(socket(event.data, event.ports[0]));
  }
});

async function socket({ url, page, protocols }, port) {
  const target = new URL(url);
  let tab = tabUnder(previewRoot, target);
  if (!tab) {
    tab = tabUnder(previewRoot, new URL(page));
    if (tab) target.pathname = `${previewRoot}${tab}${target.pathname}`;
  }
  const client = tab ? await runtimeFor(tab) : null;
  if (!client) {
    port.postMessage({ type: "close", code: 1006, reason: "The trails runtime is not running." });
    return;
  }
  client.postMessage({ type: "sw:socket", url: target.href, protocols }, [port]);
}

async function precache(except) {
  const cache = await caches.open(cacheName);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const missing = ["", ...PRECACHE.files].filter(
    (f) => !have.has(`${base}${f}`) && !except.some((prefix) => f.startsWith(prefix)),
  );
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.allSettled(missing.slice(i, i + 8).map((f) => cache.add(`${base}${f}`)));
  }
}

async function isolated(answer) {
  const response = await answer;
  if (response.type === "opaqueredirect" || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("document-isolation-policy", "isolate-and-credentialless");
  return new Response(NULL_BODY.has(response.status) ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function offline(request, url) {
  const cache = await caches.open(cacheName);
  const file = url.pathname.slice(base.length);
  if (hashed.has(file)) {
    const hit = await cache.match(request, { ignoreSearch: true });
    if (hit) return hit;
  }
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const hit = await cache.match(url.pathname);
    if (hit) return hit;
    throw error;
  }
  if (response.status === 200) {
    await cache.put(url.pathname, response.clone()).catch(() => null);
  }
  return response;
}

function tabUnder(root, url) {
  if (!url.pathname.startsWith(root)) return null;
  return url.pathname.slice(root.length).split("/")[0] || null;
}

async function runtimeFor(tab) {
  let found = null;
  let newest = -1;
  for (const client of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
    const url = new URL(client.url);
    if (url.pathname !== runtimePage && url.pathname !== sharePage) continue;
    if (url.searchParams.get("tab") !== tab) continue;
    const session = Number(url.searchParams.get("session"));
    if (session > newest) [found, newest] = [client, session];
  }
  return found;
}

const NULL_BODY = new Set([204, 205, 304]);
const EMBEDDED = new Set(["document", "iframe", "worker", "sharedworker"]);

const isolation = `${base}isolation`;
let embedderPolicy;
const embedderPolicyRead = caches
  .match(isolation, { cacheName: "trails-isolation" })
  .then((hit) => hit?.text())
  .catch(() => null)
  .then((policy) => (embedderPolicy ??= policy ?? null));

async function isolate(policy, port) {
  await embedderPolicyRead;
  embedderPolicy = policy;
  const cache = await caches.open("trails-isolation");
  await cache.put(isolation, new Response(policy));
  port.postMessage("isolated");
}

async function embedded(request, answer) {
  const [, response] = await Promise.all([embedderPolicyRead, answer]);
  const policy = embedderPolicy;
  if (!policy || response.type === "opaqueredirect" || response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set("cross-origin-embedder-policy", policy);
  const { pathname } = new URL(request.url);
  if (request.destination === "document" && !pathname.startsWith(previewRoot)) {
    headers.set("cross-origin-opener-policy", "same-origin");
  }
  return new Response(NULL_BODY.has(response.status) ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (new URL(request.url).origin !== self.location.origin) return;
  if (embedderPolicy === null || !EMBEDDED.has(request.destination)) return serve(event);
  let answer = null;
  serve({ request, respondWith: (response) => (answer = response) });
  event.respondWith(embedded(request, answer ?? fetch(request)));
});

function serve(event) {
  const url = new URL(event.request.url);
  if (url.pathname === pingPath) {
    event.respondWith(new Response(null, { status: 204, headers: { "x-trails-sw": "1" } }));
    return;
  }
  if (url.pathname === runtimePage) {
    const answer = cacheName ? offline(event.request, url) : fetch(event.request);
    event.respondWith(isolated(answer.then(whole).catch(() => dropped(url))));
    return;
  }
  const tab = tabUnder(previewRoot, url) ?? tabUnder(moduleRoot, url);
  if (tab) {
    event.respondWith(forward(event.request, url, tab));
    return;
  }
  const referrer = event.request.referrer ? new URL(event.request.referrer) : null;
  const bundled = [`${base}assets/`, "/@fs/", "/@id/", "/@vite/", "/node_modules/"].some((p) =>
    url.pathname.startsWith(p),
  );
  const from =
    referrer && referrer.origin === url.origin && !bundled ? tabUnder(previewRoot, referrer) : null;
  if (from) {
    const moved = new URL(`${previewRoot}${from}${url.pathname}${url.search}`, url.origin);
    event.respondWith(
      event.request.mode === "navigate"
        ? Response.redirect(moved.href, 302)
        : forward(event.request, moved, from),
    );
    return;
  }
  if (cacheName && event.request.method === "GET" && url.pathname.startsWith(base)) {
    event.respondWith(offline(event.request, url));
  }
}

function page(status, text) {
  return new Response(`<p style="font-family:system-ui">${text}</p>`, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

async function whole(response) {
  await response.clone().arrayBuffer();
  return response;
}

function dropped(url) {
  const message = { type: "boot-failed", text: `${url.href} did not load`, dropped: true };
  const json = JSON.stringify(message).replaceAll("<", "\\u003c");
  return page(503, `<script>parent.postMessage(${json}, location.origin)</script>`);
}

async function forward(request, url, tab) {
  const client = await runtimeFor(tab);
  if (!client) return page(503, "The trails runtime is not running. Press Restart in the editor.");
  const body =
    request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();
  const channel = new MessageChannel();
  const reply = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ANSWER_TIMEOUT);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data);
    };
  });
  client.postMessage(
    {
      type: "sw:request",
      method: request.method,
      url: url.href,
      headers: [...request.headers],
      body,
    },
    [channel.port2],
  );
  const answer = await reply;
  if (!answer) return page(504, "The trails runtime did not answer. Press Restart in the editor.");
  return new Response(answer.body, { status: answer.status, headers: answer.headers });
}
