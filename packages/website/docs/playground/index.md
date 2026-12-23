---
title: How the playground works
---

<script setup>
const playground = `${__DOCS_ROOT__}../playground/`;
</script>

<style>
.pg-fig { margin: 24px 0; }
.pg-fig svg { width: 100%; height: auto; font-family: var(--vp-font-family-base); }
.pg-fig .box { fill: var(--vp-c-bg-soft); stroke: var(--vp-c-divider); stroke-width: 1.5; }
.pg-fig .hot { fill: var(--vp-c-brand-soft); stroke: var(--vp-c-brand-1); stroke-width: 1.5; }
.pg-fig .zone { fill: none; stroke: var(--vp-c-divider); stroke-dasharray: 5 4; }
.pg-fig text { fill: var(--vp-c-text-1); font-size: 13px; }
.pg-fig .sub { fill: var(--vp-c-text-2); font-size: 11px; }
.pg-fig .lbl { fill: var(--vp-c-text-2); font-size: 11px; font-style: italic; }
.pg-fig .arr { stroke: var(--vp-c-text-2); stroke-width: 1.5; fill: none; marker-end: url(#pg-head); }
.pg-fig .arr2 { stroke: var(--vp-c-brand-1); stroke-width: 1.5; fill: none; marker-end: url(#pg-head2); }
.pg-fig figcaption { color: var(--vp-c-text-2); font-size: 14px; }
</style>

<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <defs>
    <marker id="pg-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--vp-c-text-2)" /></marker>
    <marker id="pg-head2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="var(--vp-c-brand-1)" /></marker>
  </defs>
</svg>

# How the playground works

The <a :href="playground" target="_self">playground</a> runs a real trails application in your browser tab. There is no
server behind it: the framework packages, the app's code, its SQLite database and the HTTP
requests the preview makes all stay on your machine. This page explains how the pieces fit
together.

The short version:

- **An app is one SQLite file**, an _app image_. Its source files sit in a standard SQLite
  Archive (`sqlar`) table next to the app's own tables.
- **SQLite runs as WebAssembly in a worker**, and stores each app image in the browser's Origin
  Private File System (OPFS).
- **A virtual filesystem** loads from the image and writes every edit back to it. trails reads
  files only through that filesystem, as it reads the disk under Node.
- **A service worker** acts as the app's web server. The preview's requests and the app's ES
  modules both go through it to the runtime in your tab.
- **Sharing** connects another browser straight to your tab over WebRTC. A small Cloudflare
  Worker introduces the two browsers, and Cloudflare TURN relays the traffic when they cannot
  reach each other directly.

## The pieces in one tab

<figure class="pg-fig">
<svg viewBox="0 0 760 400" role="img" aria-labelledby="pg-arch-t">
  <title id="pg-arch-t">The editor page, the runtime iframe, the SQLite worker and the service worker in one tab</title>
  <rect class="zone" x="10" y="10" width="740" height="380" rx="10" />
  <text class="lbl" x="24" y="30">one browser tab (playground origin)</text>

  <rect class="box" x="30" y="50" width="220" height="130" rx="8" />
  <text x="44" y="74" font-weight="600">Editor page</text>
  <text class="sub" x="44" y="94">index.html · src/host/</text>
  <text class="sub" x="44" y="116">Monaco editor, file tree</text>
  <text class="sub" x="44" y="134">console, database tab</text>
  <text class="sub" x="44" y="152">type-check worker</text>
  <text class="sub" x="44" y="170">(TypeScript in a Worker)</text>

  <rect class="hot" x="300" y="50" width="220" height="150" rx="8" />
  <text x="314" y="74" font-weight="600">Runtime iframe</text>
  <text class="sub" x="314" y="94">runtime.html · browser-runtime</text>
  <text class="sub" x="314" y="116">trails framework packages</text>
  <text class="sub" x="314" y="134">VirtualFs (in memory)</text>
  <text class="sub" x="314" y="152">Trails.application.call (Rack)</text>
  <text class="sub" x="314" y="170">expo-sqlite shim (async)</text>
  <text class="sub" x="314" y="188">TypeScript transpileModule</text>

  <rect class="box" x="560" y="50" width="170" height="150" rx="8" />
  <text x="574" y="74" font-weight="600">SQLite worker</text>
  <text class="sub" x="574" y="94">@sqlite.org/sqlite-wasm</text>
  <text class="sub" x="574" y="116">opfs-sahpool VFS</text>
  <text class="sub" x="574" y="134">one pool per app</text>
  <text class="sub" x="574" y="152">+ the "apps" pool</text>

  <rect class="box" x="560" y="250" width="170" height="110" rx="8" />
  <text x="574" y="274" font-weight="600">OPFS</text>
  <text class="sub" x="574" y="294">.trails-app-&lt;id&gt;/</text>
  <text class="sub" x="574" y="312">.trails-apps/</text>
  <text class="sub" x="574" y="330">(app images on disk)</text>

  <rect class="box" x="300" y="250" width="220" height="110" rx="8" />
  <text x="314" y="274" font-weight="600">Service worker</text>
  <text class="sub" x="314" y="294">sw.js · stateless</text>
  <text class="sub" x="314" y="312">/preview/&lt;tab&gt;/*  → Rack</text>
  <text class="sub" x="314" y="330">/rt/&lt;tab&gt;/&lt;run&gt;/vfs/* → modules</text>

  <rect class="box" x="30" y="250" width="220" height="110" rx="8" />
  <text x="44" y="274" font-weight="600">Preview iframe</text>
  <text class="sub" x="44" y="294">the running app's pages</text>
  <text class="sub" x="44" y="312">/preview/&lt;tab&gt;/posts …</text>

  <path class="arr" d="M250 110 L298 110" />
  <text class="lbl" x="254" y="102">host:write</text>
  <path class="arr" d="M520 125 L558 125" />
  <text class="lbl" x="522" y="117">SQL</text>
  <path class="arr" d="M645 200 L645 248" />
  <path class="arr" d="M250 305 L298 305" />
  <text class="lbl" x="254" y="297">fetch</text>
  <path class="arr" d="M410 248 L410 202" />
  <text class="lbl" x="416" y="230">request → response</text>
</svg>
<figcaption>Every box is in the same tab. The arrows carry postMessage calls or fetches the service worker intercepts; nothing goes to a server.</figcaption>
</figure>

| Piece             | Where                                           | What it does                                                                                                                                                                                                                                         |
| ----------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor page       | `playground/index.html`, `playground/src/host/` | The file tree, Monaco, the console and the database tab. It keeps a read-only copy of the file list. Every edit goes to the runtime as a `host:write` message. On restart it rebuilds the runtime iframe so each run evaluates a fresh module graph. |
| Type-check worker | `src/host/type-check.worker.ts`                 | Runs the TypeScript checker as `bin/trails build` does. It reads model attributes, associations and scopes from `db/schema.ts` and turns problems into Monaco markers. Phones do not load it.                                                        |
| Runtime iframe    | `runtime.html`, `packages/browser-runtime/`     | Loads the trails packages, registers the browser host adapters, opens the app image, boots the app, runs pending migrations and answers requests through `Trails.application.call`.                                                                  |
| SQLite worker     | `browser-runtime/lib/sqlite-worker.ts`          | Runs SQLite's official wasm build on the `opfs-sahpool` VFS. It owns every app's pool and the `apps` list, and handles one statement at a time.                                                                                                      |
| Service worker    | `browser-runtime/public/sw.js`                  | The tab's web server. It keeps no state and finds the right runtime frame from the URL on every request.                                                                                                                                             |

## An app is one SQLite file

Each app is a single SQLite database, the **app image**. It follows SQLite's guidance on
[application file formats](https://sqlite.org/appfileformat.html). The app's files are stored in a
standard [SQLite Archive](https://sqlite.org/sqlar.html) table, so ordinary SQLite tools can read an
image, such as the Blog starter the playground build serves as `images/blog.sqlite`:

```sh
sqlite3 blog.sqlite -A --list       # lists app/models/post.ts, config/routes.ts, …
sqlite3 blog.sqlite -A --extract    # unpacks the app onto disk
sqlite3 blog.sqlite "PRAGMA application_id"   # 1414679635, "TRLS"
```

<figure class="pg-fig">
<svg viewBox="0 0 760 250" role="img" aria-labelledby="pg-img-t">
  <title id="pg-img-t">The tables inside one app image</title>
  <rect class="zone" x="10" y="10" width="740" height="230" rx="10" />
  <text class="lbl" x="24" y="30">blog.sqlite — header: application_id = 0x54524C53 ("TRLS"), user_version = 1</text>

  <rect class="hot" x="30" y="50" width="230" height="170" rx="8" />
  <text x="44" y="74" font-weight="600">sqlar</text>
  <text class="sub" x="44" y="94">name · mode · mtime · sz · data</text>
  <text class="sub" x="44" y="118">app/models/post.ts</text>
  <text class="sub" x="44" y="136">app/views/posts/index.html.tse</text>
  <text class="sub" x="44" y="154">config/routes.ts</text>
  <text class="sub" x="44" y="172">db/migrate/…, db/seeds.ts</text>
  <text class="sub" x="44" y="198">the app's source code</text>

  <rect class="box" x="280" y="50" width="200" height="170" rx="8" />
  <text x="294" y="74" font-weight="600">trails_meta</text>
  <text class="sub" x="294" y="94">key · value</text>
  <text class="sub" x="294" y="118">trails (framework version)</text>
  <text class="sub" x="294" y="136">name, open</text>
  <text class="sub" x="294" y="154">forked_from, forked_hash</text>
  <text class="sub" x="294" y="172">seed_pending (code-only copy)</text>

  <rect class="box" x="500" y="50" width="230" height="170" rx="8" />
  <text x="514" y="74" font-weight="600">The app's own tables</text>
  <text class="sub" x="514" y="94">posts, comments, …</text>
  <text class="sub" x="514" y="112">schema_migrations</text>
  <text class="sub" x="514" y="130">ar_internal_metadata</text>
  <text class="sub" x="514" y="172">what the migrations create</text>
  <text class="sub" x="514" y="190">and the seeds fill in</text>
</svg>
<figcaption>Code, metadata and data share one file. Copying the file copies the whole app.</figcaption>
</figure>

- The runtime writes `data` uncompressed (`sz` is the length of `data`), which the format allows.
  When it reads a compressed row, for example from an archive written by `sqlite3 -A`, it inflates
  it with `DecompressionStream`.
- `sqlar` and `trails_meta` are listed in `SchemaDumper.ignore_tables`. They never appear in
  `db/schema.ts` or in the type checker.
- `db:drop`, `db:reset` and `db:purge` go through `ImageDatabaseTasks`, which is registered for
  SQLite with `DatabaseTasks.registerTask`. It drops every table except `sqlar`, `trails_meta` and
  `sqlite_*` and leaves the file in place. A reset gives the same app fresh data. It never deletes
  your code.

### Storage: OPFS through a SQLite worker

Images live in the browser's [Origin Private File System](https://developer.mozilla.org/docs/Web/API/File_System_API/Origin_private_file_system).
They are opened by [`@sqlite.org/sqlite-wasm`](https://sqlite.org/wasm) on its `opfs-sahpool` VFS.
That VFS writes pages to disk directly, so commits are real transactions and the whole database is
never exported after each request. It also needs no COOP/COEP headers. It runs only in a
dedicated Worker, so the runtime's expo-sqlite shim (`expo-sqlite-opfs.ts`) sends messages to that
worker. The stock `SQLite3Adapter` runs unchanged on top of the shim.

- **One pool per app.** `opfs-sahpool` holds its files exclusively. Each app therefore gets its own
  pool, `installOpfsSAHPoolVfs({ name: "trails-app-<id>", directory: ".trails-app-<id>" })`, and
  tabs on different apps never block each other. The app list is a separate small pool, `apps`.
- **A second tab on the same app** asks the tab that holds the pool for a copy over a
  `BroadcastChannel`. It runs on that copy in memory and warns that its changes are not saved.
- **No OPFS** (an older browser, or a private window: Safari's has `getDirectory()`, but it rejects with
  `UnknownError`): the shim falls back to
  in-memory [sql.js](https://sql.js.org) and the console warns that the database cannot be saved in place.
  Edited files are still kept in `localStorage`.
- **Starters** (Blog, Bookshelf, New) are images built at deploy time. They are migrated and seeded
  under Node, then fetched as `images/<id>.sqlite` and installed with `importDb`.
- **Duplicate…** in the app menu copies an image into a new pool, with its data or with code
  only. A code-only copy sets `seed_pending`. At its first boot the copy then empties every app table and runs `db:seed`.
  `forked_hash` is a SHA-256 over the parent's `sqlar` rows and records which code the copy
  started from.

## The virtual filesystem

trails reads files through ruby-compat's `FsAdapter`. Zeitwerk, the template resolver and the
migrator use it, and so does `log/development.log`. In the browser that adapter is a `VirtualFs`
(`browser-runtime/lib/vfs.ts`), an in-memory map:

1. At boot the runtime fills the `VirtualFs` from `sqlar`. Framework files the runtime adds
   itself, and anything under `/tmp` or `/log` (so
   `log/development.log` too), stay out of the image.
2. Every app write, from an edit in the editor or a generator in **Generate**, calls the VFS's
   `onWrite` hook. The hook upserts or deletes the `sqlar` row in the same database.
3. The runtime is the only process that writes to the image. The editor's edits arrive as
   `host:write` messages, so a broken app can still be fixed after a failed boot.

## The service worker is the web server

<figure class="pg-fig">
<svg viewBox="0 0 760 210" role="img" aria-labelledby="pg-sw-t">
  <title id="pg-sw-t">Two kinds of request the service worker routes to the runtime</title>
  <rect class="box" x="20" y="30" width="170" height="60" rx="8" />
  <text x="34" y="56" font-weight="600">Preview iframe</text>
  <text class="sub" x="34" y="76">GET /preview/3/posts</text>
  <rect class="box" x="20" y="120" width="170" height="60" rx="8" />
  <text x="34" y="146" font-weight="600">Runtime import()</text>
  <text class="sub" x="34" y="166">…/rt/3/7/vfs/app/models/post.ts</text>

  <rect class="hot" x="290" y="60" width="170" height="90" rx="8" />
  <text x="304" y="86" font-weight="600">sw.js</text>
  <text class="sub" x="304" y="106">matches tab 3's runtime</text>
  <text class="sub" x="304" y="124">by URL, posts the request</text>

  <rect class="box" x="560" y="30" width="180" height="60" rx="8" />
  <text x="574" y="56" font-weight="600">Rack app</text>
  <text class="sub" x="574" y="76">SCRIPT_NAME=/preview/3</text>
  <rect class="box" x="560" y="120" width="180" height="60" rx="8" />
  <text x="574" y="146" font-weight="600">VFS + transpile</text>
  <text class="sub" x="574" y="166">TS → JS module</text>

  <path class="arr" d="M190 60 L288 90" />
  <path class="arr" d="M190 150 L288 120" />
  <path class="arr" d="M460 90 L558 60" />
  <path class="arr" d="M460 120 L558 150" />
</svg>
<figcaption>Requests from the app's pages and imports of the app's own modules both go through the service worker.</figcaption>
</figure>

- **Pages.** A request under `/preview/<tab>/` goes to that tab's runtime. The runtime builds a
  Rack env with `SCRIPT_NAME=/preview/<tab>` and passes it to `Trails.application.call`, as a
  server would.
- **Modules.** `pathToFileURL("/app/models/post.ts")` resolves to a `/rt/<tab>/<run>/vfs/…` URL.
  The worker answers it with the file from the VFS, transpiled with TypeScript's
  `transpileModule`. The app's `@blazetrails/*` imports point at shims that re-export each
  package's chunk, so app code shares the framework's module instances. Each restart has a new
  `<run>` number, so the browser loads a fresh module graph.
- **Cookies.** A response built by a service worker cannot set cookies, so the runtime keeps a
  cookie jar (`cookie-jar.ts`) and passes the cookies in as `HTTP_COOKIE`. Sessions and CSRF
  tokens work as they would against a real server.
- **Action Cable.** The preview's WebSocket is replaced by a transport inside the tab
  (`tab-socket.ts`, `preview-cable.ts`), so Turbo Streams broadcasts reach the page.
- **No routing state.** The worker keeps no request or routing state; it only holds a
  versioned Cache Storage precache of the playground's own files, which it serves offline. If the browser stops it, the next
  request starts it again and the preview keeps working.

## Sharing an app over WebRTC

**Share app** in the header lets someone else use your running app. Their browser talks directly
to your tab, and your tab still runs the app and holds the database. No copy of the app or its
data is uploaded anywhere.

<figure class="pg-fig">
<svg viewBox="0 0 760 330" role="img" aria-labelledby="pg-share-t">
  <title id="pg-share-t">The host tab, the signaling Worker, TURN and the guest page</title>
  <rect class="box" x="20" y="40" width="200" height="130" rx="8" />
  <text x="34" y="64" font-weight="600">Host tab</text>
  <text class="sub" x="34" y="84">src/host/share.ts</text>
  <text class="sub" x="34" y="102">runtime answers guest</text>
  <text class="sub" x="34" y="120">requests (host:request)</text>
  <text class="sub" x="34" y="138">per-guest cookie jar</text>

  <rect class="box" x="540" y="40" width="200" height="130" rx="8" />
  <text x="554" y="64" font-weight="600">Guest page</text>
  <text class="sub" x="554" y="84">share.html, own origin</text>
  <text class="sub" x="554" y="102">its own service worker</text>
  <text class="sub" x="554" y="120">routes preview/s-&lt;guest&gt;</text>
  <text class="sub" x="554" y="138">to the data channel</text>

  <rect class="hot" x="280" y="20" width="200" height="90" rx="8" />
  <text x="294" y="44" font-weight="600">Signaling Worker</text>
  <text class="sub" x="294" y="64">Cloudflare, 1 Durable Object</text>
  <text class="sub" x="294" y="82">per share · sees SDP only</text>
  <text class="sub" x="294" y="100">/shares/:share/ice</text>

  <rect class="box" x="280" y="150" width="200" height="60" rx="8" />
  <text x="294" y="174" font-weight="600">Cloudflare TURN</text>
  <text class="sub" x="294" y="194">relay when direct fails</text>

  <path class="arr" d="M220 70 L278 55" />
  <text class="lbl" x="222" y="52">answer</text>
  <path class="arr" d="M538 70 L482 55" />
  <text class="lbl" x="500" y="52">offer</text>

  <path class="arr2" d="M220 250 L538 250" />
  <path class="arr2" d="M538 270 L220 270" />
  <text class="lbl" x="250" y="240">WebRTC data channel (DTLS): HTTP requests and responses,</text>
  <text class="lbl" x="250" y="292">JSON head + 16 KB binary chunks, direct or through TURN</text>
  <path class="arr" d="M120 170 L120 245" />
  <path class="arr" d="M640 170 L640 245" />
</svg>
<figcaption>The Worker only introduces the two browsers. After that, requests go over the data channel.</figcaption>
</figure>

1. **The host opens a share.** It claims a new share on the signaling Worker with a secret token
   that is not in the link, and shows the link.
2. **A guest opens the link** on the share's own origin, `<share-id>.<share domain>`, where the
   Worker serves the same playground build. Because the origins differ, the host's app cannot read
   the guest's own saved apps in OPFS, and one share's app cannot read or write another share's
   Cache Storage, `localStorage` or IndexedDB. The guest page refuses a link whose share id is not
   its origin's. It registers its service worker and PUTs a WebRTC offer to the Worker under its
   own id.
3. **The host answers.** It takes the oldest pending offer with its token, fetches ICE servers for
   that guest and PUTs an answer. The guest collects the answer. The Worker deletes each entry once
   it has been read, or after `SHARE_TTL_MS` (5 minutes). No one else can ever claim a share id
   again. The Worker never sees the app's requests or responses.
4. **ICE.** `GET /shares/:share/ice` returns Cloudflare STUN. With the `TURN_KEY_ID` and
   `TURN_KEY_API_TOKEN` secrets set, it also mints TURN credentials from Cloudflare Calls'
   `generate-ice-servers` with a 2-hour TTL, up to 30 a minute per share. The key stays on the Worker.
   `:53` URLs are filtered out.
5. **Requests.** The guest's service worker sends each `preview/s-<guest>/…` request over the data
   channel (`src/share/frames.ts`: a JSON head, then 16 KB binary chunks with backpressure). The
   host maps the guest's key to its own tab, rewrites URLs, `Location` and text bodies on the way
   out and `Origin`/`Referer` on the way in, and passes the request to the runtime as
   `host:request`. Each guest has its own cookie jar, and the host's jar is never touched.
6. **What a guest cannot reach.** The forwarder only accepts `preview/<tab>/…` and the module paths
   `rt/<tab>/<n>/pkg/` and `rt/<tab>/<n>/vfs/app/javascript/`. It refuses `/trails/*` (the info
   pages and migration actions) with a 403, after decoding and collapsing repeated slashes, and any
   path with a backslash or a `.` or `..` segment. Config, models, controllers and seeds are not
   served, guests never see the editor, and an error page shows a guest no source or route table.
7. **Ending.** **End share**, closing the host tab, or the connection failing shows the guest "The
   host stopped sharing". A runtime answer that takes longer than 30 seconds becomes a 504.

Limits: keep the host tab open, since a background tab may be throttled. A guest sees code changes
on its next request. Action Cable does not run over a share. On a pull request's preview, every
share uses that preview's one share origin, so shares there are not kept apart from each other.
Share origins under one domain can still set cookies for that whole domain, which other shares'
pages can read.

## WebAssembly and other dependencies

| Package                                                                                                                      | Version       | Used for                                                                           | Why this one                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [`@sqlite.org/sqlite-wasm`](https://sqlite.org/wasm)                                                                         | 3.54.1-build1 | The app image's database, in a Worker on the `opfs-sahpool` VFS                    | SQLite's official build. It writes to disk without exporting the file after each request, and needs no `SharedArrayBuffer`. |
| [`sql.js`](https://sql.js.org)                                                                                               | 1.17.0        | Fallback in-memory database where OPFS is unavailable                              | Runs SQLite in any browser, with no worker or OPFS.                                                                         |
| [`monaco-editor`](https://microsoft.github.io/monaco-editor/)                                                                | 0.58.0        | The code editor: one model per file, find and replace, problem markers             | The VS Code editor, loading only its TypeScript and HTML highlighting; problems come from the type-check worker.            |
| `typescript-5` (TypeScript 5.9)                                                                                              | 5.9.3         | `transpileModule` for app files, and the type checker in its own Worker            | The 5.x API runs in a browser. The workspace's TypeScript 7 compiler is a native binary.                                    |
| [`@noble/hashes`](https://github.com/paulmillr/noble-hashes), [`@noble/ciphers`](https://github.com/paulmillr/noble-ciphers) | 2.x           | Synchronous PBKDF2 and AES-256-GCM for `KeyGenerator` and the encrypted cookie jar | Web Crypto is async only, and these trails code paths are synchronous.                                                      |
| [`@js-temporal/polyfill`](https://github.com/js-temporal/temporal-polyfill)                                                  | 0.5           | `Temporal`, which trails' date and time types are built on                         | Not every browser has `Temporal` yet.                                                                                       |
| [`buffer`](https://github.com/feross/buffer), `path-browserify`                                                              | 6.x, 1.x      | `Buffer` and `path` for packages written against Node                              | Small, standard browser versions of the Node modules.                                                                       |
| [`yaml`](https://eemeli.org/yaml/)                                                                                           | 2.9.1         | Psych's backend (`config/*.yml`, fixtures, locales)                                | The same YAML backend trails uses under Node.                                                                               |
| `@hotwired/turbo-rails`, `@rails/actioncable`                                                                                | 8.0.x, 8.1.x  | Turbo Drive, Frames and Streams in the preview, and the Action Cable client        | The npm packages a trails app uses on any server.                                                                           |
| Cloudflare Workers, Durable Objects and Calls TURN                                                                           | —             | Signaling, relays and the guest origins for **Share app**                          | Holds no app data. One Durable Object per share keeps each exchange separate.                                               |

`wasm-vips` (Active Storage's image analyzer and variants) loads for the chat example only, and needs
`SharedArrayBuffer`. The service worker serves the runtime's frame with
`Document-Isolation-Policy: isolate-and-credentialless`, which Chromium supports from 137 on desktop
and from a later version on Android, and nothing else in the page changes. For a browser that ignores
that header, such as Firefox or Safari, the page isolates itself the first time it opens chat: it
has the service worker keep the policy it needs in Cache Storage and reloads, and from then on the service worker serves
the page with `Cross-Origin-Opener-Policy: same-origin`, and every document and worker with
`Cross-Origin-Embedder-Policy` (`credentialless`, or `require-corp` in Safari, which has no
`credentialless`). This then applies to every app's preview in that browser, not only chat's:

- Another site's page does not load in the preview, in an `<iframe>` or by following a link, unless
  that site opts in with its own `Cross-Origin-Embedder-Policy` and `Cross-Origin-Resource-Policy`.
- In Safari another site's images, scripts, styles and fonts load only if that site sends
  `Cross-Origin-Resource-Policy`, or CORS headers for an element with `crossorigin`.

**Reset files** and **Reset database** do not undo it. Clearing the site's data does, and also deletes
the apps saved in that browser.

`libxml2-wasm` (Nokogiri) is **not** loaded in the playground. Node built-ins that framework packages
import when they load (`zlib`, `net`, nodemailer's SMTP) are replaced by stub modules with the same
exports, which throw only if called.

## What the browser cannot do, and how the playground copes

| Missing in a browser                                                | Handled by                                                                                  |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| A filesystem, processes, an OS                                      | `browser-runtime/lib/host.ts` registers the VFS, a single-process adapter and an OS adapter |
| `AsyncLocalStorage`                                                 | The runtime handles one request at a time                                                   |
| Setting cookies from a service worker response                      | The runtime's cookie jar                                                                    |
| Synchronous `require` (`@blazetrails/sqlite3` uses `createRequire`) | A `node:module` shim and `runtime.html`'s import map                                        |
| Precompiled `.tse` templates (`bin/trails build`)                   | `setTemplateCompiler` compiles each template from its source the first time it renders      |
