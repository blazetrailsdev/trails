<script>
  import "@fontsource-variable/bricolage-grotesque";
  import "@fontsource-variable/instrument-sans";
  import "@fontsource-variable/jetbrains-mono";
  import "#lib/brand.css";
  import { resolve } from "$app/paths";
  import { onMount, untrack } from "svelte";
  import { startFlowField } from "#lib/flow-field.ts";

  let { data } = $props();
  const trailsVersion = untrack(() => data.trailsVersion);

  const repo = "https://github.com/blazetrailsdev/trails";
  const tree = `${repo}/tree/main`;

  const navLeft = [
    { label: "Source", href: repo },
    { label: "API", href: resolve("docs/api/README") },
    { label: "Playground", href: resolve("playground/") },
  ];
  const navRight = [
    { label: "Docs", href: resolve("docs/") },
    { label: "Guides", href: resolve("docs/guides/") },
    { label: "JS-native", href: resolve("/is-js-native"), current: true },
  ];

  const script = [
    { cmd: "pnpm add -g @blazetrails/trails" },
    { cmd: "trails new blog && cd blog" },
    { cmd: "trails generate scaffold Post title:string body:text" },
    { out: "      invoke  active_record" },
    { out: "      create    db/migrate/20261130155147_create_posts.ts" },
    { out: "      create    app/models/post.ts" },
    { out: "      invoke  resource_route" },
    { out: '       route    this.resources("posts");' },
    { out: "      invoke  scaffold-controller" },
    { out: "      create    app/controllers/posts-controller.ts" },
    { out: "      invoke    tse" },
    { out: "      create      app/views/posts/index.html.tse" },
    { out: "      create      app/views/posts/show.html.tse" },
    { out: "      create      app/views/posts/_form.html.tse" },
    { out: "      create      test/system/posts.test.ts" },
    { cmd: "trails db:create db:migrate db:test:prepare" },
    { out: "Created database 'storage/development.sqlite3'" },
    { out: "Created database 'storage/test.sqlite3'" },
    { out: "== 20261130155147 CreatePosts: migrating ======================" },
    { out: '-- createTable("posts")' },
    { out: "   -> 0.0041s" },
    { out: "== 20261130155147 CreatePosts: migrated (0.0060s) =============" },
    { cmd: "trails server" },
    { out: "=> Booting Node" },
    { out: `=> Trails ${trailsVersion} application starting in development http://localhost:3000` },
    { out: "=> Run `bin/trails server --help` for more startup options" },
    { out: "* Listening on http://localhost:3000" },
  ];

  const runtimes = ["Node", "Bun", "Cloudflare Workers", "AWS Lambda", "React Native", "Electron", "Your browser"];

  const engines = [
    { name: "better-sqlite3", adapter: "sqlite3", where: "Node, synchronous and fast. On Bun, the same adapter picks bun:sqlite for you." },
    { name: "node:sqlite", adapter: "node-sqlite", where: "Node's built-in module: no native addon to compile or ship." },
    { name: "bun:sqlite", adapter: "bun-sqlite", where: "Bun's built-in driver." },
    { name: "libsql", adapter: "libsql", where: "Turso and libSQL. Use libsql-remote for a hosted database." },
    { name: "expo-sqlite", adapter: "expo-sqlite", where: "React Native on iOS and Android, run by Hermes." },
    { name: "sql.js", adapter: "expo-sqlite", where: "WebAssembly SQLite in a browser tab, behind the same adapter through @blazetrails/browser-runtime." },
  ];

  const targets = [
    { tag: "Serverless", title: "Cloudflare Workers", body: "Bundled with Vite, on Postgres through Hyperdrive.", href: `${tree}/examples/cloudflare-worker` },
    { tag: "Serverless", title: "AWS Lambda", body: "One Vite bundle on SQLite through node:sqlite, so no native addon, or on RDS Postgres.", href: `${tree}/examples/serverless-lambda` },
    { tag: "Mobile", title: "React Native", body: "Active Record models and migrations on the device, over expo-sqlite.", href: `${tree}/examples/react-native-notes` },
    { tag: "Desktop", title: "Electron", body: "A full trails app, a port of 37signals' Writebook, in a desktop window.", href: `${tree}/examples/electron-writebook` },
    { tag: "Browser", title: "A browser tab", body: "The whole stack on sql.js, with no server at all.", href: `${tree}/examples/browser-sqlite` },
    { tag: "Server", title: "Any server", body: "Plain Node with native type stripping, served by node:http.", href: `${tree}/examples/conduit` },
  ];

  let engine = $state(0);
  let tablist;

  const onTabKey = (e) => {
    const last = engines.length - 1;
    const next = { ArrowRight: engine === last ? 0 : engine + 1, ArrowLeft: engine === 0 ? last : engine - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    engine = next;
    tablist.querySelectorAll('[role="tab"]')[next].focus();
  };
  let lit = $state(0);
  let typed = $state(script.map(() => ""));
  let row = $state(0);
  let js = $state(false);
  let field;

  onMount(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    let stop = startFlowField(field, mq.matches);
    const restart = () => {
      stop();
      stop = startFlowField(field, mq.matches);
    };
    mq.addEventListener("change", restart);
    return () => {
      mq.removeEventListener("change", restart);
      stop();
    };
  });

  onMount(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      typed = script.map((l) => l.cmd ?? l.out);
      row = script.length;
      return;
    }
    const timers = [];
    const spin = setInterval(() => (lit = (lit + 1) % runtimes.length), 1400);
    let t = 600;
    script.forEach((l, i) => {
      const text = l.cmd ?? l.out;
      if (l.cmd) {
        for (let c = 1; c <= text.length; c++) {
          timers.push(setTimeout(() => ((typed[i] = text.slice(0, c)), (row = i)), t));
          t += 38;
        }
        t += 450;
      } else {
        timers.push(setTimeout(() => ((typed[i] = text), (row = i)), t));
        t += 110;
      }
    });
    timers.push(setTimeout(() => (row = script.length), t));
    return () => {
      clearInterval(spin);
      timers.forEach(clearTimeout);
    };
  });

  onMount(() => {
    js = true;
    const els = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
      { threshold: 0.15 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  });
</script>

<svelte:head>
  <title>trails is JS-native</title>
  <meta name="description" content="trails is Rails' conventions written as native TypeScript: ESM, async/await, Temporal, Vite, pnpm and bun, SQLite on every runtime, and deploys wherever JavaScript runs." />
</svelte:head>

<div class="page" class:js>
  <canvas class="field" bind:this={field} aria-hidden="true"></canvas>
  <div class="bg" aria-hidden="true">
    <div class="grid-lines"></div>
    <div class="blob b1"></div>
    <div class="blob b2"></div>
    <div class="blob b3"></div>
  </div>

  <nav class="nav">
    <ul class="left">{#each navLeft as l}<li><a href={l.href}>{l.label}</a></li>{/each}</ul>
    <a href={resolve("/")} class="mark" title="BlazeTrails home">
      <span class="wm" aria-hidden="true"><span class="blaze">blaze</span><span class="trails">trails</span></span>
      <span class="sr-only">blazetrails</span>
    </a>
    <ul class="right">{#each navRight as l}<li><a href={l.href} aria-current={l.current ? "page" : undefined}>{l.label}</a></li>{/each}</ul>
  </nav>

  <header class="hero">
    <span class="eyebrow">trails is JS-native</span>
    <h1 class="scrim">Rails&rsquo; conventions.<br /><span class="glow">JavaScript&rsquo;s runtime.</span></h1>
    <p class="lede scrim">trails is not Ruby in disguise. It is TypeScript from the first line, built on the tools JavaScript developers already use, and it runs wherever JavaScript runs.</p>

    <div class="term" role="img" aria-label="Terminal: pnpm add -g @blazetrails/trails, then trails new blog, then trails generate scaffold Post title:string body:text, which creates a migration, model, route, controller, views and tests, then trails db:create db:migrate db:test:prepare, which creates the development and test SQLite databases and runs the CreatePosts migration, then trails server, which boots the app and listens on http://localhost:3000.">
      <div class="bar"><i></i><i></i><i></i><span>~/code</span></div>
      <pre>{#each script as l, i}{#if typed[i]}<span class={l.cmd ? "cmd" : "out"}>{#if l.cmd}<b>$</b> {/if}{typed[i]}{#if row === i}<span class="caret"></span>{/if}</span>
{/if}{/each}{#if row >= script.length}<span class="caret"></span>{/if}</pre>
    </div>

    <ul class="runtimes" aria-label="Runtimes trails runs on">
      {#each runtimes as r, i}<li class:on={lit === i}>{r}</li>{/each}
    </ul>
  </header>

  <section class="statement reveal"><div class="scrim">
    <h2>No Ruby at run time.</h2>
    <p class="intro">No Ruby interpreter, no transpiler, no VM. Nothing in trails runs, parses or evaluates Ruby.</p>
    <p class="small">Each Rails framework is ported by hand to TypeScript, method by method, so a Rails developer recognizes every name. What runs is ordinary JavaScript. Templates (<code>.tse</code>, TypeScript Embedded) compile ahead of time to TypeScript functions, so nothing evaluates generated code at run time. The <code>ruby-compat</code> package, a library of Ruby semantics Rails depends on (<code>dup</code>, <code>fetch</code>, mixins), is TypeScript through and through.</p>
  </div></section>

  <section class="features">
    <article class="reveal">
      <span class="num">01</span>
      <h3>Typed from end to end.</h3>
      <p>Types come straight from your database, through your app, and out into OpenAPI. <code>bin/trails build</code> reads <code>db/schema.ts</code>, the schema dumped from your real database, so every model attribute has its column&rsquo;s type with nothing to declare by hand. The autoloader writes a typed constant table too, so <code>constantize("Post")</code> type-checks as <code>typeof Post</code>. Views are type-checked, so a template that passes the wrong locals to a partial fails the build, not the request. The OpenAPI document is built from what each action passes to <code>render</code>, so your frontend, in whatever framework you choose, works from the database&rsquo;s real types. It&rsquo;s all compiled quickly by the TypeScript 7 native compiler.</p>
    </article>
    <article class="reveal">
      <span class="num">02</span>
      <h3>async/await and ESM.</h3>
      <p>Queries, validations, saves, jobs and mail delivery return real promises that you <code>await</code>. No fibers, no hidden blocking. Every package is an ES module. trails&rsquo; own lint gates fail the build on any promise that nothing awaits or handles, so a rejection never disappears.</p>
    </article>
    <article class="reveal">
      <span class="num">03</span>
      <h3>Temporal for dates and times.</h3>
      <p>Active Support&rsquo;s time zones, durations and date math are built on <code>Temporal</code>: <code>Instant</code>, <code>PlainDate</code>, <code>ZonedDateTime</code>. Temporal was chosen for precision. JavaScript&rsquo;s <code>Date</code> stops at milliseconds, but database timestamps carry microseconds and Ruby&rsquo;s <code>Time</code> keeps nanoseconds. Temporal keeps every digit, so a timestamp isn&rsquo;t truncated on its way through your app. Where a runtime doesn&rsquo;t ship Temporal yet, trails loads the official polyfill.</p>
    </article>
    <article class="reveal">
      <span class="num">04</span>
      <h3>WebSockets on Node&rsquo;s event loop.</h3>
      <p>Rails&rsquo; Action Cable runs its own selector thread (nio4r) to watch sockets. Node already has an event loop, so trails drops the selector and lets Node say when a socket is readable. Frames are parsed by the npm <code>websocket-driver</code>, the JavaScript sibling of the gem Rails uses, and the official <code>@rails/actioncable</code> client connects unchanged.</p>
    </article>
  </section>

  <section class="panel reveal">
    <h2>Modern frontend.<br />Your framework.</h2>
    <p class="intro">One language, backend and frontend: models, controllers and views are TypeScript, and your UI can be too.</p>
    <div class="trio">
      <div><h3>Vite serves your assets.</h3><p>trails ports <code>vite_ruby</code> and <code>vite_rails</code>, so <code>trails new</code> gives you a Vite dev server with hot reloading and a production manifest. Every generated <code>vite.config.ts</code> adds <a href={resolve("docs/api/@blazetrails/vite-plugin-trails/README")}><code>@blazetrails/vite-plugin-trails</code></a>, which runs Zeitwerk&rsquo;s autoloading through Vite&rsquo;s import graph, so there is nothing to wire up in <code>config/environment.ts</code> and vitest loads your app through the same graph. By default Vite runs beside <code>trails server</code> in a second process, as Rails does. Or create the app with <code>--dev-server=in-process</code>: <code>trails server</code> then loads your app through Vite&rsquo;s module runner, one process serves the app and its assets, and a changed file reloads through Vite&rsquo;s hot update. Both are supported. <code>vite build</code> bundles the app for a Node server, a Cloudflare Worker or Lambda. The app generator also accepts bun, webpack, esbuild or rollup.</p></div>
      <div><h3>Bring your own frontend.</h3><p>Use React, Ember.js, Svelte or Vue through Vite, or skip the single-page app and update pages over the wire with <a href={resolve("docs/api/@blazetrails/turbo/README")}>Turbo</a> and <a href={resolve("docs/api/@blazetrails/stimulus/README")}>Stimulus</a>, using Hotwire&rsquo;s official npm packages.</p></div>
      <div><h3>pnpm and bun.</h3><p>A new app is a pnpm project, and trails installs just as easily with bun. Move an app to bun and the generators follow: the install tasks see <code>bun.lockb</code> and use bun.</p></div>
    </div>
  </section>

  <section class="sqlite reveal">
    <h2 class="scrim">One SQLite.<br /><span class="glow">Every runtime.</span></h2>
    <p class="intro scrim">trails&rsquo; <code>sqlite3</code> package ports the Ruby gem&rsquo;s API once and runs it on six engines. Your models don&rsquo;t change. One line of config does.</p>
    <div class="tabs" role="tablist" aria-label="SQLite engine" bind:this={tablist}>
      {#each engines as e, i}
        <button
          role="tab"
          id="engine-tab-{i}"
          aria-selected={engine === i}
          aria-controls="engine-panel"
          tabindex={engine === i ? 0 : -1}
          onclick={() => (engine = i)}
          onkeydown={onTabKey}>{e.name}</button
        >
      {/each}
    </div>
    <div class="panel-tab" role="tabpanel" id="engine-panel" aria-labelledby="engine-tab-{engine}" tabindex="0">
    <div class="code-pair">
      <div class="code">
        <div class="file">config/database.ts</div>
        <pre>{#key engine}const db = &#123;
  adapter: <span class="flash"><s>"{engines[engine].adapter}"</s></span>,
  database: "db/app.sqlite3",
&#125;;{/key}
export default &#123; development: db, test: db, production: db &#125;;</pre>
      </div>
      <div class="code">
        <div class="file">app/models/post.ts &middot; unchanged</div>
        <pre>class Post extends Base &#123;
  declare title: string;
  declare published: boolean;

  static &#123;
    Post.validates("title", &#123; presence: true &#125;);
  &#125;
&#125;

await Post.createBang(&#123; title: "Hello" &#125;);</pre>
      </div>
    </div>
    <p class="where scrim">{engines[engine].where}</p>
    </div>
    <p class="fine scrim">A few features depend on what the engine exposes. Interrupting a running query needs libsql or expo-sqlite, and user-defined SQL functions need better-sqlite3 or node:sqlite. Elsewhere those calls raise <code>NotImplementedError</code>. PostgreSQL and MySQL/MariaDB are supported too.</p>
  </section>

  <section class="deploy">
    <h2 class="reveal scrim">Deploy wherever.</h2>
    <p class="fine scrim">Each card links to a working example app in the repository.</p>
    <div class="cards">
      {#each targets as t, i}
        <a class="card reveal" style="--d:{i}" href={t.href}>
          <span class="tag">{t.tag}</span>
          <strong>{t.title}</strong>
          <span>{t.body}</span>
        </a>
      {/each}
    </div>
  </section>

  <section class="statement reveal"><div class="scrim">
    <h2>OpenAPI, from types you already wrote.</h2>
    <p class="small">The OpenAPI generator reads your routes and your controllers&rsquo; TypeScript types and writes an OpenAPI document to <code>tmp/openapi.json</code>, with no annotations to maintain. In development, <code>/trails/info/api</code> renders it. Run it with <code>--check</code> in CI to fail the build when the API changed and the document wasn&rsquo;t regenerated.</p>
  </div></section>

  <section class="cta reveal"><div class="scrim">
    <h2>See it run.</h2>
    <p class="intro">The playground boots a full trails app, models to views, in this browser tab.</p>
    <div class="buttons">
      <a class="button" href={resolve("playground/")}>Open the playground</a>
      <a class="button ghost" href={resolve("docs/guides/")}>Read the guides</a>
    </div>
  </div></section>

  <footer class="foot">
    <ul>
      <li><a href={repo}>Source</a></li>
      <li>Built by <a href="https://dean.is">Dean Marano</a></li>
      <li><a href="{repo}/blob/main/LICENSES.md">License</a></li>
    </ul>
    <p>trails is an independent TypeScript re-implementation of Ruby on Rails. The Rails trademarks are exclusively licensed to the Rails Foundation. Uses of ‘Rails’ and ‘Ruby on Rails’ in this website are for identification purposes only and do not imply an endorsement by or affiliation with Rails, the trademark owner, or the Rails Foundation.</p>
  </footer>
</div>

<style>
  .page {
    --orange: var(--bt-orange);
    --mango: var(--bt-mango);
    --night: #120b07;
    --night-2: #1d130d;
    --line: rgb(242 176 30 / 0.14);
    --text: #f6e9da;
    --muted: #d2bfab;
    --display: var(--bt-font-display);
    --sans: var(--bt-font-sans);
    --mono: var(--bt-font-mono);
    position: relative;
    isolation: isolate;
    overflow: hidden;
    background: var(--night);
    color: var(--text);
    font: 20px/1.5 var(--sans);
    text-align: center;
  }
  a { color: inherit; text-decoration: underline; text-decoration-color: var(--orange); text-underline-offset: 3px; }
  .page :global(code) { font: 0.88em var(--mono); background: rgb(255 255 255 / 0.06); border: 1px solid var(--line); border-radius: 4px; padding: 0.05em 0.35em; }
  h1, h2, h3 { font-family: var(--display); margin: 0 auto; }
  h1 { font-size: 88px; line-height: 0.95; font-weight: 800; letter-spacing: -0.04em; max-width: 1100px; }
  h2 { font-size: 64px; line-height: 1; font-weight: 800; letter-spacing: -0.035em; margin-bottom: 1.25rem; }
  h3 { font-size: 26px; line-height: 1.15; color: var(--mango); margin-bottom: 0.6rem; }
  .glow { background: linear-gradient(90deg, var(--orange), var(--mango), var(--orange)); background-size: 200% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: shimmer 6s linear infinite; }
  .intro { font-size: 28px; line-height: 1.3; max-width: 860px; margin: 0 auto 1rem; }
  .small { font-size: 20px; line-height: 1.55; max-width: 860px; margin: 1rem auto 0; color: var(--muted); }
  .fine { font-size: 14px; line-height: 1.5; max-width: 760px; margin: 1.5rem auto 0; color: var(--muted); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .bg { position: absolute; inset: 0; z-index: -1; pointer-events: none; overflow: hidden; }
  .field { position: fixed; inset: 0; width: 100%; height: 100%; z-index: -1; pointer-events: none; opacity: 0.6; }
  .bg { z-index: -2; }
  .scrim { position: relative; }
  .scrim::before { content: ""; position: absolute; inset: -16px -28px; z-index: -1; border-radius: 40px; background: rgb(18 11 7 / 0.86); filter: blur(22px); pointer-events: none; }
  .grid-lines { position: absolute; inset: -50% -10% 0; background-image: linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px); background-size: 64px 64px; mask: radial-gradient(ellipse 70% 40% at 50% 12%, #000 10%, transparent 75%); transform: perspective(700px) rotateX(55deg); transform-origin: top; animation: drift 18s linear infinite; }
  .blob { position: absolute; border-radius: 50%; filter: blur(90px); opacity: 0.22; mix-blend-mode: screen; }
  .b1 { width: 620px; height: 620px; background: var(--orange); top: -180px; left: -160px; animation: float1 22s ease-in-out infinite; }
  .b2 { width: 520px; height: 520px; background: var(--mango); top: 900px; right: -200px; opacity: 0.14; animation: float2 26s ease-in-out infinite; }
  .b3 { width: 700px; height: 700px; background: #b3261e; top: 2400px; left: -240px; opacity: 0.18; animation: float1 30s ease-in-out infinite reverse; }

  @keyframes shimmer { to { background-position: -200% 0; } }
  @keyframes drift { to { background-position: 0 64px, 64px 0; } }
  @keyframes float1 { 50% { transform: translate(180px, 140px) scale(1.15); } }
  @keyframes float2 { 50% { transform: translate(-160px, -120px) scale(0.9); } }
  @keyframes blink { 50% { opacity: 0; } }
  @keyframes pop { from { background: rgb(242 176 30 / 0.35); } }
  .nav { display: grid; background: linear-gradient(rgb(18 11 7 / 0.9), rgb(18 11 7 / 0.6)); grid-template-columns: 1fr auto 1fr; align-items: center; gap: 40px; padding: 20px 40px; }
  .nav ul { display: flex; gap: 32px; list-style: none; margin: 0; padding: 0; font-size: 15px; font-weight: 600; }
  .nav a { text-decoration: none; color: var(--muted); }
  .nav a:hover, .nav a[aria-current="page"] { color: var(--text); }
  .nav a[aria-current="page"] { text-decoration: underline; text-decoration-color: var(--mango); }
  .left { justify-content: flex-end; }
  .mark { text-decoration: none; }
  .wm { font: 800 40px/1 var(--display); letter-spacing: -0.045em; color: var(--text); }
  .blaze { color: var(--orange); }
  .trails { position: relative; display: inline-block; padding-bottom: 0.16em; }
  .trails::after { content: ""; position: absolute; left: 0; right: 0.04em; bottom: -0.02em; height: 0.16em; background: var(--mango); -webkit-mask: var(--bt-wordmark-underline) center / 100% 100% no-repeat; mask: var(--bt-wordmark-underline) center / 100% 100% no-repeat; }
  .hero { padding: 70px 24px 110px; }
  .eyebrow { display: inline-block; font: 600 13px var(--mono); letter-spacing: 0.12em; text-transform: uppercase; color: var(--mango); border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; margin-bottom: 28px; background: rgb(242 176 30 / 0.06); }
  .lede { font-size: 24px; line-height: 1.4; max-width: 720px; margin: 28px auto 48px; color: var(--muted); }
  .term { max-width: 720px; margin: 0 auto; text-align: left; background: rgb(10 6 4 / 0.96); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 30px 80px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(232 89 12 / 0.15), 0 0 60px rgb(232 89 12 / 0.18); backdrop-filter: blur(8px); }
  .bar { display: flex; align-items: center; gap: 7px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
  .bar i { width: 11px; height: 11px; border-radius: 50%; background: #3a2a1f; }
  .bar i:first-child { background: var(--orange); }
  .bar i:nth-child(2) { background: var(--mango); }
  .bar span { margin-left: 8px; font: 12px var(--mono); color: var(--muted); }
  .term pre { margin: 0; padding: 20px 22px 24px; min-height: calc(28 * 1.75em + 44px); font: 15px/1.75 var(--mono); white-space: pre; overflow-x: auto; font-variant-ligatures: none; }
  .term .cmd b { color: var(--mango); font-weight: 400; }
  .term .out { color: var(--muted); }
  .caret { display: inline-block; width: 9px; height: 1.1em; vertical-align: -0.2em; background: var(--orange); animation: blink 1s steps(1) infinite; }
  .runtimes { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; list-style: none; padding: 0; margin: 44px auto 0; max-width: 900px; }
  .runtimes li { font: 600 14px var(--mono); padding: 8px 14px; border-radius: 999px; border: 1px solid var(--line); color: var(--muted); background: var(--night);
    transition: all 0.4s ease; }
  .runtimes li.on { color: #1a0f08; background: var(--mango); border-color: var(--mango); box-shadow: 0 0 24px rgb(242 176 30 / 0.55); transform: translateY(-2px); }
  section { padding: 100px 24px; }
  .statement { max-width: 1000px; margin: 0 auto; }
  .features { display: grid; grid-template-columns: repeat(2, minmax(0, 540px)); justify-content: center; gap: 28px; text-align: left; }
  .features article { position: relative; padding: 34px 32px; border-radius: 14px; background: linear-gradient(160deg, #241812, #1a110b); border: 1px solid var(--line); transition: transform 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease; }
  .features article:hover { transform: translateY(-4px); border-color: rgb(232 89 12 / 0.5); box-shadow: 0 20px 50px rgb(232 89 12 / 0.15); }
  .features p, .trio p { font-size: 17px; line-height: 1.6; margin: 0; color: var(--muted); }
  .num { display: block; font: 700 13px var(--mono); color: var(--mango); margin-bottom: 14px; }

  .panel { max-width: 1170px; margin: 0 auto; border-radius: 18px; background: radial-gradient(ellipse at top, rgb(232 89 12 / 0.18), transparent 60%), var(--night-2); border: 1px solid var(--line); padding: 80px 60px; }
  .trio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 36px; text-align: left; margin-top: 40px; }

  .tabs { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 40px auto 20px; }
  .tabs button { font: 600 14px var(--mono); color: var(--muted); background: #1d130d; border: 1px solid var(--line); border-radius: 8px; padding: 9px 16px; cursor: pointer; transition: all 0.2s ease; }
  .tabs button:hover { color: var(--text); border-color: var(--orange); }
  .tabs button[aria-selected="true"] { color: #1a0f08; background: var(--orange); border-color: var(--orange); box-shadow: 0 0 22px rgb(232 89 12 / 0.5); }
  .panel-tab:focus-visible { outline: 2px solid var(--mango); outline-offset: 8px; border-radius: 12px; }
  .code-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 540px)); justify-content: center; gap: 20px; text-align: left; }
  .code { background: rgb(10 6 4 / 0.96); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  .file { font: 12px var(--mono); color: var(--muted); padding: 9px 16px; border-bottom: 1px solid var(--line); }
  .code pre { margin: 0; padding: 18px; font: 14px/1.65 var(--mono); overflow-x: auto; }
  .code s { text-decoration: none; color: var(--mango); }
  .flash { display: inline-block; border-radius: 4px; animation: pop 0.9s ease-out; }
  .where { font-size: 17px; color: var(--text); margin: 20px auto 0; max-width: 700px; min-height: 2.6em; }

  .cards { display: grid; grid-template-columns: repeat(3, 320px); justify-content: center; gap: 40px 26px; margin-top: 50px; }
  .card { position: relative; display: flex; flex-direction: column; gap: 8px; padding: 36px 24px 26px; border-radius: 12px; background: var(--night-2); border: 1px solid var(--line); text-decoration: none; font-size: 16px; line-height: 1.45; color: var(--muted); transition: transform 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease; transition-delay: calc(var(--d, 0) * 70ms); }
  .card strong { font: 700 24px/1.2 var(--display); color: var(--text); }
  .card:hover { transform: translateY(-6px) rotate(-0.4deg); border-color: var(--orange); box-shadow: 0 24px 50px rgb(232 89 12 / 0.22); }
  .tag { position: absolute; top: -11px; left: 50%; transform: translateX(-50%); background: var(--mango); color: #1a0f08; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 10px; border-radius: 3px; }

  .buttons { display: flex; justify-content: center; gap: 16px; flex-wrap: wrap; margin-top: 24px; }
  .button { background: linear-gradient(90deg, #c2410c, #b33f0a); color: #fff; text-decoration: none; font-weight: 700; font-size: 18px; padding: 15px 28px; border-radius: 10px; box-shadow: 0 10px 30px rgb(194 65 12 / 0.45); transition: transform 0.2s ease, box-shadow 0.2s ease; }
  .button:hover { transform: translateY(-2px); box-shadow: 0 16px 40px rgb(232 89 12 / 0.55); }
  .button.ghost { background: none; color: var(--text); border: 1px solid var(--orange); box-shadow: none; }

  .foot { padding: 50px 24px; background: rgb(18 11 7 / 0.94); font-size: 13px; border-top: 1px solid var(--line); }
  .foot ul { display: flex; justify-content: center; gap: 28px; list-style: none; margin: 0 0 12px; padding: 0; }
  .foot p { margin: 0 auto; max-width: 900px; color: var(--muted); }
  .js .reveal { opacity: 0; transform: translateY(28px); transition: opacity 0.7s ease, transform 0.7s ease; }
  .js .reveal:global(.in) { opacity: 1; transform: none; }
  .js .card.reveal:global(.in):hover { transform: translateY(-6px) rotate(-0.4deg); }

  @media (prefers-reduced-motion: reduce) {
    .page *, .page *::before, .page *::after { animation: none !important; transition: none !important; }
    .js .reveal { opacity: 1; transform: none; }
    }

  @media (max-width: 1100px) {
    .cards { grid-template-columns: repeat(2, minmax(0, 320px)); }
    .trio { grid-template-columns: 1fr; }
  }
  @media (max-width: 900px) {
    h1 { font-size: 46px; }
    h2 { font-size: 36px; }
    h3 { font-size: 22px; }
    .lede { font-size: 19px; }
    .intro { font-size: 21px; }
    .small { font-size: 17px; }
    section { padding: 70px 16px; }
    .nav { grid-template-columns: 1fr; gap: 12px; padding: 16px; }
    .mark { order: -1; justify-self: center; }
    .nav ul { justify-content: center; flex-wrap: wrap; gap: 16px; }
    .features, .cards, .code-pair { grid-template-columns: 1fr; }
    .panel { padding: 50px 20px; }
    .term pre { font-size: 12px; }
    .nav a, .foot a { display: inline-block; padding: 4px 0; }
  }
</style>
