# trails in the browser, on SQLite

A trails application that runs entirely in a browser tab, on SQLite compiled to WebAssembly
(`@sqlite.org/sqlite-wasm`, on OPFS or in memory). The page is an editor: a file tree and editor over the app's source, a preview where
trails serves the app's pages, and a console showing the app's output, the Rails log included.
Edit a file and the app restarts with the change.

Around that loop the page has:

- **Files**: create, rename and delete files; a deleted file can be brought back with **Undo** for
  ten seconds. A new model, controller or migration starts from a
  skeleton, and a migration waits for Restart, so a half-written one never runs
- **Errors where you look**: a syntax error names its file and line over the preview, in the file
  tree and in the editor's gutter; a view that does not compile is marked the same way on its own
  line, and the app keeps running, so the error page names that view when it is rendered. A
  `<%# locals: (...) %>` signature is checked only when its view is rendered
- **A console line**: `await Post.count()` runs in the booted app with every model in scope, as
  `trails console` does
- **Type checking as `bin/trails build` does it**: a model declares no attributes, associations or
  scopes; the checker writes them in from `db/schema.ts`, which the runtime dumps after every
  migration, as `db:migrate` does. The booted app gives it the route helpers, and those Devise
  defines for each `deviseFor`, such as `currentUser`. A name it does not know in a view is not
  marked unless it is read from `this`. Phones, which show no editor, load no checker
- **A database tab**: each table and its rows, read from the same SQLite database
- **Routes**: the preview's Routes button opens `/trails/info/routes`
- **One app per tab**: each tab runs its own runtime, and a preview keeps working after the
  browser stops the service worker
- **A phone** shows the running app alone; the editor needs a wider screen
- **Mail**: a message that `@blazetrails/letter-opener` opens gets its own browser tab, served from
  the app's `tmp/letter-opener`. One the browser blocks is listed in a notice with
  an Open button, as is every one once a share guest has used the app. Messages last until the
  page is reloaded

```bash
# from packages/website
pnpm playground:dev     # Vite dev server; open the printed URL
pnpm playground:build   # a static bundle in static/playground, which the website serves at /playground/
pnpm playground:smoke   # headless Chromium: boot, create a post through the form, edit a view, restart
DIST=$PWD/static/playground BASE=/playground/ pnpm playground:smoke   # the same walk over a built bundle
BROWSER=firefox pnpm playground:smoke   # or webkit; the service-worker stop step is Chromium-only (CDP)
```

**Share app** shows only in a build with `VITE_SHARE_SIGNALING_URL` and `VITE_SHARE_ORIGIN`
(`src/share/frames.ts`). A `*` in the second is the share's id, which gives each share its own
origin. The workflows set both from repository variables; run the **Share signaling** workflow by
hand after changing one:

- `SHARE_SIGNALING_URL`: the signaling Worker's `workers.dev` URL. `share-signaling.yml` deploys
  the Worker once it is set, and PR previews then offer **Share app**, with guests on
  `pr-<N>-share.<project>.pages.dev`. `CLOUDFLARE_API_TOKEN` needs Workers edit access as well as
  Pages
- `SHARE_DOMAIN`: the domain shares run under, one subdomain each. Its zone must be on Cloudflare,
  with a proxied wildcard DNS record and a certificate covering `*.<SHARE_DOMAIN>`; the deploy
  adds the Worker's route, so the token also needs the zone's Workers Routes edit access. The main
  site shows **Share app** once both variables are set. Use a domain that hosts nothing else,
  since the route takes every subdomain. Known gap: one share's app can set a cookie for the whole
  domain, and other shares' pages can read it
- `SHARE_ALLOWED_ORIGINS` (optional): the playground's origins, `https://blazetrails.dev` by
  default; the deploy adds the share and preview origins

Two repository secrets, `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`, are a Cloudflare TURN key's id and
API token. Run **Share signaling** by hand after setting them: it stores them on the Worker, which then
answers TURN servers as well as STUN. Without them a guest whose network blocks direct connections cannot connect.

![The editor: file tree, source, the app in the preview, and its log in the console](docs/screenshots/index-editor-light.png)

The bare URL opens on a splash that offers the starters and loads no app's data. `#app=<id>` names
the app to open (`&file=`, `&line=` and `&path=` open a file, a line and a page in it), and the
loading screen covers the window until the app's files arrive, then the preview until its first page does.

| The splash                                                                        | The app's files have arrived                                                               |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| ![The splash, which lists the starters](docs/screenshots/splash-editor-light.png) | ![The flame in the preview while the app boots](docs/screenshots/booting-editor-light.png) |

The app menu, the open app's name in the header, lists your apps and holds every per-app action:
**New app…** starts one from the New starter (`templates/new/`, one route and one page) or
from an example, **Duplicate…** copies the open app with its data or with a freshly seeded
database, and **Reset files** and **Reset database** put back the starter's code or its seed rows.
The bar under the header shows whether the app is running and restarts it.

![The app menu](docs/screenshots/app-menu-light.png)

Four example apps ship, each with its own saved files and database: `examples/chat` is Chat, a group chat app (a port of Campfire), `examples/devise-gallery` is the Devise gallery, accounts built with Devise and the gems around it, `templates/bookshelf/` is Bookshelf, a book-review app over a catalogue of public domain
books (each linking to its Project Gutenberg page), and `examples/browser-sqlite` is a small blog, laid out the way `trails generate scaffold` lays one out
and styled with the trails website's brand (orange and mango, Bricolage Grotesque, Instrument
Sans and Fira Code), light or dark by the browser's color scheme. The layout loads its fonts from Google Fonts on purpose: it is ordinary app code that renders the same
under Node, and the editor's bundled fonts are not assets the app serves. Offline, the preview falls
back to system fonts. It runs unchanged under Node.

**Generate** in the file tree opens a dialog listing every generator `bin/trails generate`
offers, enumerated from trailties with each one's description; choosing one shows its Thor
arguments and options as a form, and running it logs the equivalent `$ bin/trails generate …`
line. Trailties' generators and their templates are served from the virtual filesystem, and the
files they write join the tree. The editor is Monaco: Ctrl+F (Ctrl+H) finds and replaces in the
open file, and Escape then Tab leaves it. The database is kept in IndexedDB; a second tab on the same example runs its own
copy and is told nothing it changes is saved. In the console, framework frames of a trace fold
under "Framework Trace".

The blog exercises:

- **Routing**: `root`, `resources("posts")` with all seven actions, and `comments` nested under
  posts (`only: ["create", "destroy"]`)
- **Controllers**: a `beforeAction` loader, strong parameters (`params.expect`), flash notices
  through `redirectTo(..., { notice })`, `render("new", { status: ":unprocessable_content" })`
  for invalid input, and 303 redirects after a write
- **Models**: `hasMany("comments", { dependent: "destroy" })`, `belongsTo("post", { counterCache:
true })`, presence and length validations, a `beforeValidation` callback that squishes the
  title, and two named scopes (`published`, `recent`)
- **Views**: a layout with `contentFor("title")` and `csrfMetaTags`; `_form`, `_post` and
  `_comment` partials, with collection rendering; `formWith` on a record and on a nested
  `[post, comment]`; `linkTo`, `linkToUnlessCurrent`, `buttonTo` with `method: "delete"`, `domId`,
  `pluralize`, `truncate`, `simpleFormat` and `timeAgoInWords`
- **Seeds**: `db/seeds.ts`, a trip-report blog with drafts and comment threads, loaded when the
  database is first created, as `db:prepare` does. **Reset database** reseeds it
- **Migrations**: two, with a foreign key, a boolean default and a counter-cache column

Bookshelf exercises:

- **Routing**: `books` with `reviews` and `shelvings` nested under them, read-only `authors`,
  `genres` and `tags`, and a singular `resource("session")` for choosing who you are reading as
- **Controllers**: an `ApplicationController` `beforeAction` that reads the current reader from
  the session, a search form over `params.get("q")`, `findOrInitializeBy` to move a book between
  shelves, and `redirectBackOrTo`
- **Models**: `hasMany … through` (tags through taggings, a reader's books through shelvings),
  two counter caches on one model, scoped uniqueness ("one review per reader per book"), a
  `search` scope joining authors with `sanitizeSqlLike`, a `topRated` scope, and an `afterSave` /
  `afterDestroy` callback that keeps a book's average rating current
- **Views**: `formWith` without a model for search and the reader switcher, `collectionSelect`,
  `select`, `searchField`, `buttonTo` with `params`, and partials shared across pages
- **Seeds**: 29 public domain books by 19 authors, with genres, tags, four readers, their
  shelves and reviews

Chat exercises:

- **Action Cable and Turbo Streams**: a message sent in a room appears on the page without a
  reload, broadcast over the tab's in-process cable; a Share app guest sees the host's messages
  the same way
- **Authentication**: a signed `session_token` cookie, `rateLimit` on sign-in and CSRF. The
  preview opens signed in as Mara (`mara@example.com`); sign out and sign in as any other seeded
  user (`theo@example.com`, `priya@example.com`, …) with the password `secret123456`
- **Active Storage**: avatars and image uploads stored in the tab, served through blob routes
- **Action Text and Lexxy**: rich-text messages with mentions and link previews
- **Active Job**: `Room::PushMessageJob` and others on the async adapter, in the tab
- **Assets**: chat's Stimulus controllers and stylesheets, built ahead by Vite into
  `public/vite-playground` (read-only in the editor)
- **Seeds**: ten people, five rooms, direct messages, boosts and attachments, built into the
  example's image. When the app is first opened, and after **Reset database**, the tab shifts
  every seeded timestamp by one amount so the newest message is from now. Chat needs OPFS for
  SQLite's FTS5, and is fetched only when it is opened; `pnpm playground:smoke` fails if opening
  it transfers more than 15 MB

The Devise gallery exercises:

- **Engines**: Devise, OmniAuth, devise-invitable, devise-passwordless, devise-security,
  devise-two-factor, devise-webauthn and devise-i18n load together, with their controllers, views,
  mailers and locales
- **WebAuthn**: `pnpm playground:smoke` verifies a credential and a sign-in with it in the tab, for
  ES256, RS256 and Ed25519. The app loads the browser script of devise-webauthn, which Vite builds
  ahead into `public/vite-playground`, as it does for chat. In Chromium the smoke test also adds a
  [passkey](../../../examples/devise-gallery/README.md#passkeys) with a virtual authenticator, signs in
  with it, and removes it. Firefox and WebKit have no virtual one, so there it checks that the page opens
  and the script loads. Checked by hand on 2027-01-01 in Safari 27.2 (22625.2.8.11.9) on macOS: a
  passkey is created, and signs in alone, both in the preview and in a new tab
- **Accounts**: sign-up, confirmation, sign-in, password reset, locking and timeouts, on
  [one page](../../../examples/devise-gallery/README.md#the-classic-account). Others have
  [magic links](../../../examples/devise-gallery/README.md#magic-links),
  [invitations](../../../examples/devise-gallery/README.md#invitations),
  [two-factor sign-in](../../../examples/devise-gallery/README.md#two-factor-sign-in), a
  [strict account](../../../examples/devise-gallery/README.md#the-strict-account) and
  [OmniAuth](../../../examples/devise-gallery/README.md#sign-in-with-developer).
  `pnpm playground:smoke` goes through a flow of each
- **Languages**: every Devise page and message in
  [five languages](../../../examples/devise-gallery/README.md#languages)
- **Reloading**: an edit to `ApplicationController` reloads the engines' controllers that extend it,
  without a restart
- **Mail**: each message opens in a new browser tab, and its link carries on in that tab with the same
  session. The app is configured as it is on Node
- **Size**: it is fetched only when it is opened; `pnpm playground:smoke` fails if opening it
  transfers more than 4 MB that the blog does not load, not counting the type declarations and other
  files only the editor uses

| The index                                                                | A message, in its own tab                                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| ![The Devise gallery's index](docs/screenshots/devise-preview-light.png) | ![A confirmation message](docs/screenshots/devise-message-light.png) |

Each app boots through `Trails.initializeBang()`, autoloads through Zeitwerk, migrates through
`MigrationContext`, and answers requests through `Trails.application.call`, as it would under
Node. `pnpm playground:smoke` walks the whole thing; `SCREENSHOTS=<dir> pnpm playground:smoke` (and `COLOR_SCHEME=dark` for the dark set)
saves the images here.

|       | A failed validation                                                 | A post and its comments                               |
| ----- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| Light | ![Validation errors](docs/screenshots/validation-preview-light.png) | ![Post page](docs/screenshots/show-preview-light.png) |
| Dark  | ![Validation errors](docs/screenshots/validation-preview-dark.png)  | ![Post page](docs/screenshots/show-preview-dark.png)  |

A syntax error, the database tab, and the page at phone width:

| A syntax error                                                    | The database tab                                                | A phone                                             |
| ----------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- |
| ![A syntax error](docs/screenshots/syntax-error-editor-light.png) | ![The database tab](docs/screenshots/database-editor-light.png) | ![A phone](docs/screenshots/phone-editor-light.png) |

The editor in dark mode:

![The editor in dark mode](docs/screenshots/index-editor-dark.png)

## How it fits together

| Piece                                                       | What it does                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Editor (`index.html`, `src/host/`)                          | Monaco, one model per file, with type-check problems as its markers. Holds the files and the database bytes (both kept in `localStorage`), and recreates the runtime iframe on every restart, so each run evaluates a fresh module graph                                                                                                   |
| Runtime iframe (`runtime.html`, `src/runtime/main.ts`)      | Loads the framework packages, registers the browser host adapters, boots the app, runs pending migrations, and answers requests                                                                                                                                                                                                            |
| Virtual filesystem (`src/runtime/vfs.ts`)                   | An in-memory ruby-compat `FsAdapter`. Zeitwerk, the template resolver and the migrator read the app's files from it; the app's `log/development.log` is written to it and tailed into the console                                                                                                                                          |
| Service worker (`public/sw.js`)                             | Sends a tab's `/preview/<tab>/*` requests to that tab's runtime, which hands them to the Rack app with `SCRIPT_NAME=/preview/<tab>`, and serves the app's modules: `pathToFileURL("/app/models/post.ts")` is a `/rt/<tab>/<run>/vfs/...` URL the worker answers. It keeps no state: it finds the runtime frame by its URL on every request |
| Module loading (`src/runtime/modules.ts`)                   | Transpiles an app file with TypeScript's `transpileModule`, and points its `@blazetrails/*` imports at shims that `export *` from the URL each package is served at (by the dev server, or as its own chunk in a build), so app code shares the framework's module instances and live bindings                                             |
| Templates (`src/runtime/template-compiler.ts`)              | A trails app precompiles `.tse` with `bin/trails build`; here the source is in the editor, so `setTemplateCompiler` builds the same stand-in module from it at first render                                                                                                                                                                |
| SQLite (`packages/browser-runtime/lib/expo-sqlite-opfs.ts`) | The app's `database.ts` says `adapter: "expo-sqlite"`; the runtime answers expo-sqlite's async API with sqlite-wasm (on OPFS, or in memory where a browser has none), so the stock `SQLite3Adapter` runs unchanged                                                                                                                         |

### A starter's packages and engines

`PACKAGE_NAMES` in `packages/browser-runtime/lib/package-names.ts` lists, per starter, every
specifier its app can import. Each name is resolved from that starter's own directory, so add the
package to the starter's `package.json` as well. An import off the list fails with an error that
names it. Each starter gets its own module, which only that starter's runtime loads, and
its own type declarations for whatever the other starters do not list.

The runtime seats every listed workspace package, so an engine's views, locales, routes,
controllers, helpers, mailers and models are found under `/node_modules/@blazetrails/<package>`, as
on Node. A module is fetched when the app first loads it, and a locale file only when
`config.i18n.availableLocales` names its locale or is unset. A locale file whose name holds no
locale (`defaults.js`) is always fetched. An app imports each engine it uses in
`config/application.ts`, since a tab has no `node_modules` for `Bundler.require` to read.

The service worker's precache leaves out a chunk only one starter needs, and one that only lazy
starters (`precache: false` in `src/host/examples.ts`) share.

## What a browser needs that Node does not

`config/application.ts` sets no `secretKeyBase`: in development trails generates
`tmp/local_secret.txt`, as Rails does, and the editor keeps `tmp/` across restarts.

Each was hit booting this app in Chromium, and each is handled in this example rather than in
trails:

| Breakpoint                                                                                                                                      | Handled by                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No filesystem, process, OS or YAML backend                                                                                                      | `src/runtime/host.ts` registers a VFS, a single-process adapter, an OS adapter, and the npm `yaml` package as Psych's backend                                        |
| Web Crypto is async-only, but `KeyGenerator`'s `pbkdf2Sync` and the cookie jar's AES-256-GCM are synchronous                                    | `packages/browser-runtime/lib/crypto.ts`, a crypto adapter on `@noble/hashes` and `@noble/ciphers`, and `ed25519.ts` beside it for Ed25519 signatures                |
| Packages import Node built-ins at module scope (`zlib` in encryption, `net` and nodemailer in `mail`)                                           | `vite.config.ts` gives each built-in a module with the same export names that throws only when called; nodemailer's SMTP client is a stub                            |
| A tab cannot look up DNS, which `email-validator` does to check that an email's domain takes mail                                               | the `node:dns/promises` shim, which says that every domain does                                                                                                      |
| `@blazetrails/sqlite3` reaches expo-sqlite through `createRequire(import.meta.url)` and, in its engine, a computed `import()`                   | the `node:module` shim's `createRequire`, and `runtime.html`'s import map                                                                                            |
| `Buffer` and `Temporal` are not browser globals                                                                                                 | the `buffer` and `@js-temporal/polyfill` packages, installed before anything loads                                                                                   |
| A response a service worker builds cannot set a cookie, and a page cannot send `Cookie` through `fetch`, so the session and CSRF token are lost | `src/runtime/cookie-jar.ts` keeps the preview's cookies and passes them as `HTTP_COOKIE`                                                                             |
| A network change fails every request in flight (`net::ERR_NETWORK_CHANGED`), and a document keeps a failed module import                        | `src/host/main.ts` starts the app again in a new iframe, up to three attempts (`sw.js` reports a dropped `runtime.html`); `index.html` reloads the page the same way |
| The browser has no `AsyncLocalStorage`, so two overlapping requests share one execution context                                                 | the runtime handles one request at a time                                                                                                                            |
