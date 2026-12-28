<script>
  import { resolve } from "$app/paths";
  import { navLeft, navRight } from "#lib/nav.ts";

  let { current } = $props();
</script>

<nav class="nav">
  <ul class="left">{#each navLeft as l}<li><a href={l.href}>{l.label}</a></li>{/each}</ul>
  <a href={resolve("/")} class="mark" title="BlazeTrails home">
    <span class="wm" aria-hidden="true"><span class="blaze">blaze</span><span class="trails">trails</span></span>
    <span class="sr-only">blazetrails</span>
  </a>
  <ul class="right">{#each navRight as l}<li><a href={l.href} aria-current={current && l.href === resolve(current) ? "page" : undefined}>{l.label}</a></li>{/each}</ul>
</nav>

<style>
  a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  .sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .nav { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 40px; padding: 20px 40px; }
  .nav ul { display: flex; gap: 36px; list-style: none; margin: 0; padding: 0; font-size: 16px; font-weight: 600; }
  .left { justify-content: flex-end; }
  .mark { text-decoration: none; }
  .wm { font: 800 44px/1 var(--bt-font-display); letter-spacing: -0.045em; color: var(--bt-text); }
  .blaze { color: var(--bt-orange); }
  .trails { position: relative; display: inline-block; padding-bottom: 0.16em; }
  .trails::after { content: ""; position: absolute; left: 0; right: 0.04em; bottom: -0.02em; height: 0.16em; background: var(--bt-mango); -webkit-mask: var(--bt-wordmark-underline) center / 100% 100% no-repeat; mask: var(--bt-wordmark-underline) center / 100% 100% no-repeat; }
  .nav a[aria-current="page"] { text-decoration-color: var(--bt-mango); text-decoration-thickness: 3px; }
  @media (max-width: 900px) {
    .nav { grid-template-columns: 1fr; gap: 12px; }
    .mark { order: -1; justify-self: center; }
    .nav ul { justify-content: center; flex-wrap: wrap; gap: 16px; }
    .nav li a { display: inline-block; padding: 4px 0; }
  }
</style>
