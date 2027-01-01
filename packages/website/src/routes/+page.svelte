<script>
  import "@fontsource-variable/bricolage-grotesque";
  import "@fontsource-variable/instrument-sans";
  import "@fontsource-variable/jetbrains-mono";
  import "#lib/brand.css";
  import { resolve } from "$app/paths";
  import blog from "#lib/home/blog.jpg";
  import chat from "#lib/home/chat.jpg";
  import devise from "#lib/home/devise.jpg";
  import playgroundShot from "#lib/home/playground.jpg";
  import Install from "#lib/Install.svelte";
  import { REPO as repo } from "#lib/nav.ts";
  import SiteFooter from "#lib/SiteFooter.svelte";
  import SiteNav from "#lib/SiteNav.svelte";
  import TrailScene from "#lib/TrailScene.svelte";

  let { data } = $props();

  const playground = resolve("playground/");
  const num = (n) => n.toLocaleString("en-US");

  const paths = {
    rails: {
      sign: "I know Rails",
      lens: "For Rails people",
      intro: "You could have written this yourself. That is the point: your years of Rails still count.",
      end: "You already know the way.",
      endBody: "Open an app and edit a controller. It will feel like home, with types.",
      more: { label: "See every ported gem", href: resolve("/loves-rails") },
    },
    js: {
      sign: "I know JavaScript",
      lens: "For JavaScript people",
      intro: "Six jobs you would normally pick six libraries for. Here they already know about each other.",
      end: "One framework, start to finish.",
      endBody: "Open an app and edit a controller. No Ruby required, at any point.",
      more: { label: "See how it is JS native", href: resolve("/is-js-native") },
    },
  };
  let path = $state("rails");
  let walk;

  const follow = (key) => {
    path = key;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    walk.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  };
</script>

<svelte:head>
  <title>BlazeTrails: Rails, rebuilt in TypeScript</title>
  <meta name="description" content="trails is Rails rebuilt in TypeScript: one framework for models, views, jobs, mail and live updates, with a compiler checking all of it. Try it in your browser." />
</svelte:head>

<div class="page">
  <div class="top">
    <SiteNav />
    <header class="hero">
      <h1>The Rails way, on JavaScript&rsquo;s ground.</h1>
      <p class="lead">trails is Rails rebuilt in TypeScript: one framework for models, views, jobs, mail and live updates, with a compiler checking all of it.</p>
      <div class="buttons">
        <a class="button" href={playground}>Open the playground</a>
        <a class="button ghost" href="#start">Install</a>
      </div>
    </header>
    <TrailScene />
    <div class="signs" role="group" aria-label="Which do you know?">
      {#each Object.entries(paths) as [key, p]}
        <button aria-pressed={path === key} onclick={() => follow(key)}>{p.sign}</button>
      {/each}
    </div>
  </div>

  <section class="ground play">
    <div class="w">
      <a class="shot" href="{playground}#app=blog" aria-label="Open this blog app in the playground">
        <picture>
          <source media="(max-width: 640px)" srcset={blog} width="840" height="693" />
          <img src={playgroundShot} width="1440" height="900" alt="The trails playground running a blog app, with its list of posts" />
        </picture>
      </a>
      <div class="cap">
        <h2>A whole app, running in a browser tab.</h2>
        <p class="lead">Edit a file and the app restarts. The framework, the SQLite database and the app’s requests stay on your machine unless you share it. <a href="{playground}#app=blog">Open it in the playground</a></p>
      </div>
    </div>
  </section>

  <section class="ground band" id="walk" bind:this={walk}>
    <div class="w">
      <div class="split">
        <h2>Follow one post through the whole stack.</h2>
        <div class="stack">
          <p class="lead">{paths[path].intro}</p>
          <div class="lens" role="group" aria-label="Explain it">
            {#each Object.entries(paths) as [key, p]}
              <button aria-pressed={path === key} onclick={() => (path = key)}>{p.lens}</button>
            {/each}
          </div>
        </div>
      </div>
      <ol>
        {#each data.stops as s}
          <li>
            <div class="say"><h3>{s.title}</h3><p>{s[path]}</p></div>
            <svg viewBox="0 0 44 44" aria-hidden="true"><path d="M22 2 42 22 22 42 2 22Z" fill="#e8590c" /><path d="M22 2 42 22 22 42Z" fill="#c2470a" /><path d="M22 13 31 22 22 31 13 22Z" fill="#fff3d9" /></svg>
            <div class="code"><a href="{repo}/{s.href}">{s.file}</a>{@html s.html}</div>
          </li>
        {/each}
      </ol>
    </div>
  </section>

  <section class="band mango">
    <div class="w split mid">
      <div class="stack">
        <h2>Wrong turns get caught at the trailhead.</h2>
        <p class="lead">Misspell a method in the action that publishes a post and the build stops you, with the fix in the message. Templates are checked the same way, including the ones that become email.</p>
      </div>
      <div class="code"><span>app/controllers/posts-controller.ts</span>{@html data.caught}</div>
    </div>
  </section>

  {#if data.tests}
    <section class="band">
      <div class="w split mid">
        <h2>{Math.floor((data.tests.matched / data.tests.total) * 100)}% of the way up.</h2>
        <div class="stack">
          <p class="lead">We climb with the original&rsquo;s own tests. {num(data.tests.matched)} of the {num(data.tests.total)} we compare, from Rails and the gems around it, are ported and running.</p>
          <p class="fine">Counted by matching test names against each gem&rsquo;s own suite. Tests ruled out for good are not in the total.</p>
        </div>
      </div>
    </section>
  {/if}

  <section class="band camp">
    <div class="w">
      <h2>See who&rsquo;s camped here.</h2>
      <p class="lead">Two bigger apps, both running in the playground.</p>
      <div class="apps">
        <a href="{playground}#app=chat"><img src={chat} width="840" height="693" loading="lazy" alt="The chat app: a room full of messages" /><h3>Chat</h3><p>A port of 37signals&rsquo; Campfire, live over Action Cable.</p></a>
        <a href="{playground}#app=devise"><img src={devise} width="840" height="693" loading="lazy" alt="The Devise gallery’s list of sign-in flows" /><h3>Devise gallery</h3><p>Magic links, invitations, lockout and two-factor codes.</p></a>
      </div>
      <p class="lead">Off the browser: <a href="{repo}/{data.example}/electron-writebook">Bookshelf</a>, a port of 37signals&rsquo; Writebook, as a desktop app, <a href="{repo}/{data.example}/cloudflare-worker">Cloudflare Workers</a>, <a href="{repo}/{data.example}/serverless-lambda">AWS Lambda</a>, and Trailmap, the tracker that runs this project.</p>
    </div>
  </section>

  <section class="band start" id="start">
    <h2>{paths[path].end}</h2>
    <p class="lead">{paths[path].endBody}</p>
    <div class="buttons">
      <a class="button" href={playground}>Open the playground</a>
      <a class="button ghost" href={paths[path].more.href}>{paths[path].more.label}</a>
    </div>
    <Install />
    <p class="fine">trails is in alpha. <strong>AI was used to build it:</strong> most of its code, tests and docs were written by Claude, working from the vendored Rails source under human direction and review.</p>
  </section>

  <SiteFooter />
</div>

<style>
  .page { --ring: var(--bt-text); background: var(--bt-bg); color: var(--bt-text); font: 18px/1.5 var(--bt-font-sans); overflow-x: clip; }
  a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  h1, h2, h3 { font-family: var(--bt-font-display); font-weight: 800; letter-spacing: -0.03em; line-height: 1.02; margin: 0; text-wrap: balance; }
  h1 { font-size: clamp(42px, 7vw, 88px); max-width: 13em; }
  h2 { font-size: clamp(34px, 4.8vw, 60px); }
  h3 { font-size: clamp(24px, 2.6vw, 34px); }
  p { margin: 0; text-wrap: pretty; }
  img { display: block; width: 100%; height: auto; }
  :focus-visible { outline: 3px solid var(--ring); outline-offset: 3px; }
  .signs button:focus-visible, .lens button:focus-visible, .code > a:focus-visible { outline-color: currentColor; outline-offset: -6px; }
  .w { width: min(1240px, 100% - clamp(32px, 8vw, 112px)); margin-inline: auto; }
  .band { padding-block: clamp(56px, 8vw, 112px); }
  .lead { font-size: clamp(19px, 1.8vw, 24px); line-height: 1.4; max-width: 34em; }
  .fine { font-size: 15px; max-width: 46em; color: var(--bt-muted); }
  .stack { display: grid; gap: 20px; }
  .split { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: 24px clamp(28px, 5vw, 72px); align-items: end; }
  .split.mid { align-items: center; }

  .top { --sky: #fbd98c; position: relative; background: var(--sky); overflow: hidden; }
  :global(html.dark) .top { --sky: #2a1a12; }
  .top :global(nav), .hero { position: relative; z-index: 1; }
  .hero { display: grid; justify-items: center; gap: 20px; padding: clamp(12px, 2vw, 32px) 16px 0; text-align: center; }
  .buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; }
  .button { display: inline-flex; align-items: center; min-height: 54px; padding: 10px 26px; border-radius: 8px; background: #2b1d14; color: #fff; font-weight: 700; text-decoration: none; }
  .button:hover { background: #000; }
  .button.ghost { background: none; color: inherit; box-shadow: inset 0 0 0 2px currentColor; }
  .start .button:not(.ghost), :global(html.dark) .button:not(.ghost) { background: #c2470a; }
  .start .button:not(.ghost):hover, :global(html.dark) .button:not(.ghost):hover { background: #a33b07; }

  .signs { position: absolute; z-index: 1; left: 50%; bottom: clamp(40px, 6vw, 96px); transform: translateX(-50%); width: max-content; max-width: calc(100% - 24px); display: flex; gap: clamp(12px, 16vw, 240px); }
  .signs button { min-height: 64px; padding: 18px 26px; border: 0; background: #fff3d9; color: #2b1d14; font: 800 clamp(18px, 2.2vw, 30px) / 1.05 var(--bt-font-display); letter-spacing: -0.02em; cursor: pointer; }
  .signs button:first-child { clip-path: polygon(18px 0, 100% 0, 100% 100%, 18px 100%, 0 50%); padding-left: 38px; }
  .signs button:last-child { clip-path: polygon(0 0, calc(100% - 18px) 0, 100% 50%, calc(100% - 18px) 100%, 0 100%); padding-right: 38px; }
  .signs button[aria-pressed="true"] { background: #2b1d14; color: #fff; }
  .signs button:hover, .signs button:focus-visible { background: var(--bt-mango); color: #2b1d14; }

  .ground { --ring: #fbf1e4; background: #3d2416; color: #fbf1e4; }
  .play { padding-bottom: clamp(24px, 4vw, 56px); }
  .shot { display: block; border-radius: 12px; overflow: hidden; box-shadow: 0 30px 70px rgb(0 0 0 / 0.45); }
  .cap { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 14px clamp(28px, 5vw, 72px); margin-top: 32px; }

  .lens { display: flex; justify-self: start; border-radius: 8px; overflow: hidden; box-shadow: inset 0 0 0 2px var(--bt-mango); }
  .lens button { min-height: 48px; padding: 6px 20px; border: 0; background: none; color: inherit; font: 700 16px/1.2 var(--bt-font-sans); cursor: pointer; }
  .lens button[aria-pressed="true"] { background: var(--bt-mango); color: #2b1d14; }

  ol { --dot: 84px; list-style: none; margin: 56px 0 0; padding: 0; }
  li { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) var(--dot) minmax(0, 1.25fr); align-items: center; padding-block: 28px; }
  li::before { content: ""; position: absolute; top: 0; bottom: 0; left: calc((100% - var(--dot)) / 2.25 + 40px); border-left: 5px dashed var(--bt-mango); }
  li:first-child::before { top: 50%; }
  li:last-child::before { bottom: 50%; }
  li > svg { position: relative; width: 44px; height: 44px; margin: auto; }
  .say p { margin-top: 10px; color: #f0dcc4; }
  .code { min-width: 0; border-radius: 8px; overflow: hidden; background: var(--bt-code-bg); color: #e4d2bc; }
  .code > a, .code > span { display: block; text-decoration: none; padding: 10px 20px; background: var(--bt-code-bar); font: 14px var(--bt-font-mono); overflow-wrap: anywhere; }
  .code > a:hover { text-decoration: underline; }
  .code :global(pre) { margin: 0; padding: 20px; font: 14px/1.65 var(--bt-font-mono); background: none !important; overflow-x: auto; }
  .code :global(.squiggle) { text-decoration: underline wavy #ff5d5d; text-underline-offset: 4px; }
  .code :global(.tip) { display: block; margin: 6px 0 4px; padding: 10px 14px; white-space: pre-wrap; overflow-wrap: anywhere; background: #4a1a12; border-radius: 6px; color: #ffc2b8; }

  .mango { --ring: #2b1d14; background: var(--bt-mango); color: #2b1d14; }
  .camp { --ring: #fff; background: #c2470a; color: #fff; }
  .camp .lead { margin-top: 16px; }
  .apps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; margin-block: 44px 40px; }
  .apps a { display: grid; gap: 12px; align-content: start; text-decoration: none; }
  .apps a:hover h3, .apps a:focus-visible h3 { text-decoration: underline; }
  .apps img { border-radius: 8px; aspect-ratio: 840 / 620; object-fit: cover; object-position: top; }
  .start { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: 24px; padding-inline: 16px; background: var(--bt-tint); text-align: center; }
  .start > :global(.install) { width: 100%; margin-top: 16px; }

  @media (max-width: 820px) {
    .split, .cap, .apps { grid-template-columns: minmax(0, 1fr); }
    li { grid-template-columns: 44px minmax(0, 1fr); gap: 16px 14px; }
    li::before { left: 20px; }
    li:first-child::before { top: 40px; }
    li:last-child::before { bottom: calc(100% - 50px); }
    li > svg { grid-area: 1 / 1; margin: 0 auto auto; }
    .say { grid-area: 1 / 2; }
    .code { grid-column: 2; }
    .split > .code { grid-column: 1; }
  }
  @media (max-width: 640px) {
    .signs { width: calc(100% - 24px); }
    .signs button { flex: 1; padding-inline: 16px; }
    .signs button:first-child { padding-left: 28px; }
    .signs button:last-child { padding-right: 28px; }
    .code :global(pre) { font-size: 13px; padding: 16px; }
  }
</style>
