<script>
  import { onMount, untrack } from "svelte";

  let { version } = $props();

  const script = [
    { cmd: "pnpm add -g @blazetrails/trailties" },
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
    { out: `=> Trails ${untrack(() => version).replace("-", ".")} application starting in development http://localhost:3000` },
    { out: "=> Run `bin/trails server --help` for more startup options" },
    { out: "* Listening on http://localhost:3000" },
  ];

  let typed = $state(script.map(() => ""));
  let row = $state(0);

  onMount(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      typed = script.map((l) => l.cmd ?? l.out);
      row = script.length;
      return;
    }
    const timers = [];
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
    return () => timers.forEach(clearTimeout);
  });
</script>

<div class="term" role="img" aria-label="Terminal: pnpm add -g @blazetrails/trailties, then trails new blog, then trails generate scaffold Post title:string body:text, which creates a migration, model, route, controller, views and tests, then trails db:create db:migrate db:test:prepare, which creates the development and test SQLite databases and runs the CreatePosts migration, then trails server, which boots the app and listens on http://localhost:3000.">
  <div class="bar"><i></i><i></i><i></i><span>~/code</span></div>
  <pre>{#each script as l, i}{#if typed[i]}<span class={l.cmd ? "cmd" : "out"}>{#if l.cmd}<b>$</b> {/if}{typed[i]}{#if row === i}<span class="caret"></span>{/if}</span>
{/if}{/each}{#if row >= script.length}<span class="caret"></span>{/if}</pre>
</div>

<style>
  @keyframes blink { 50% { opacity: 0; } }
  .term { --orange: var(--bt-orange); --mango: var(--bt-mango); --line: rgb(242 176 30 / 0.14); --muted: #d2bfab; --mono: var(--bt-font-mono); color: #f6e9da; max-width: 720px; margin: 0 auto; text-align: left; background: rgb(10 6 4 / 0.96); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 30px 80px rgb(0 0 0 / 0.5), 0 0 0 1px rgb(232 89 12 / 0.15), 0 0 60px rgb(232 89 12 / 0.18); backdrop-filter: blur(8px); }
  .bar { display: flex; align-items: center; gap: 7px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
  .bar i { width: 11px; height: 11px; border-radius: 50%; background: #3a2a1f; }
  .bar i:first-child { background: var(--orange); }
  .bar i:nth-child(2) { background: var(--mango); }
  .bar span { margin-left: 8px; font: 12px var(--mono); color: var(--muted); }
  .term pre { margin: 0; padding: 20px 22px 24px; min-height: calc(28 * 1.75em + 44px); font: 15px/1.75 var(--mono); white-space: pre; overflow-x: auto; font-variant-ligatures: none; }
  .term .cmd b { color: var(--mango); font-weight: 400; }
  .term .out { color: var(--muted); }
  .caret { display: inline-block; width: 9px; height: 1.1em; vertical-align: -0.2em; background: var(--orange); animation: blink 1s steps(1) infinite; }

  @media (prefers-reduced-motion: reduce) {
    .caret { animation: none; }
  }
  @media (max-width: 900px) {
    .term pre { font-size: 12px; }
  }
</style>
