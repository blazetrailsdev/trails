---
layout: home
hero:
  name: BlazeTrails
  text: Rails API for TypeScript
  tagline: A re-implementation of Rails in TypeScript, method by method. The same names, the same behaviour, on Node, in the browser and at the edge.
  actions:
    - theme: brand
      text: Get started
      link: /guides/getting-started
    - theme: alt
      text: Guides
      link: /guides/
    - theme: alt
      text: API reference
      link: /api/README
---

<script setup>
import { withBase } from "vitepress";
import { data } from "./packages/home.data.ts";

const api = (dir) => `${__DOCS_ROOT__}api/@blazetrails/${dir}/README`;
const start = [
  { title: "Getting Started", text: "Create an app with the trails CLI and build your first model, controller and view.", link: "guides/getting-started" },
  { title: "Trails Idioms", text: "How Ruby blocks, symbols, mixins and async translate to TypeScript.", link: "guides/idioms" },
  { title: "Guides", text: "The Rails Guides, ported: Active Record, Action Pack, Action View and more.", link: "guides/" },
  { title: "Examples", text: "Full apps on Lambda, Cloudflare Workers, React Native, Electron and the browser.", link: "examples" },
];
</script>

<div class="bt-home">

<section>
<h2 class="bt-h">Start here</h2>
<div class="bt-grid bt-start">
  <a v-for="s in start" :key="s.title" class="bt-card" :href="withBase(`/${s.link}`)">
    <strong>{{ s.title }}</strong>
    <span>{{ s.text }}</span>
  </a>
</div>
</section>

<section>
<h2 class="bt-h">Packages</h2>
<p class="bt-lede">Every published <code>@blazetrails</code> package, grouped as the API reference groups them. Each page has the package's API, its npm dependencies and how much of its Rails counterpart is ported.</p>
<div v-for="f in data" :key="f.text" class="bt-group">
  <h3 class="bt-h3">{{ f.text }}</h3>
  <div class="bt-grid">
    <div v-for="p in f.packages" :key="p.dir" class="bt-item">
      <a class="bt-card" :href="api(p.dir)" target="_self">
        <span class="bt-name"><code>{{ p.dir }}</code><small v-if="p.api && p.railsCounterpart">{{ p.api }} of {{ p.railsCounterpart }}</small></span>
        <span v-if="p.description" class="bt-desc">{{ p.description }}</span>
      </a>
      <span v-if="p.includes.length" class="bt-inc">with <template v-for="(dir, i) in p.includes" :key="dir"><a :href="api(dir)" target="_self">{{ dir }}</a><template v-if="i < p.includes.length - 1">, </template></template></span>
    </div>
  </div>
</div>
</section>

</div>

<style scoped>
.bt-home { max-width: 1152px; margin: 0 auto; padding: 0 24px 64px; }
.bt-h { font-family: var(--bt-font-display); color: var(--bt-orange); font-weight: 800; font-size: 28px; letter-spacing: -0.03em; margin: 48px 0 16px; }
.bt-h3 { font-family: var(--bt-font-display); font-size: 18px; font-weight: 700; margin: 28px 0 12px; }
.bt-lede { color: var(--vp-c-text-2); max-width: 720px; margin: 0 0 8px; }
.bt-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); }
.bt-card { display: flex; flex-direction: column; gap: 6px; padding: 16px; border: 1px solid var(--vp-c-border); border-radius: 10px; background: var(--vp-c-bg-soft); color: var(--vp-c-text-1); text-decoration: none; transition: border-color .15s, transform .15s; }
.bt-card:hover { border-color: var(--vp-c-brand-1); transform: translateY(-1px); }
.bt-start .bt-card strong { color: var(--vp-c-brand-1); font-size: 16px; }
.bt-start .bt-card span { color: var(--vp-c-text-2); font-size: 14px; }
.bt-name { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.bt-name code { color: var(--vp-c-brand-1); font-weight: 600; background: none; padding: 0; }
.bt-name small { color: var(--vp-c-text-3); font-size: 12px; white-space: nowrap; }
.bt-desc { color: var(--vp-c-text-2); font-size: 13px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.bt-item { display: flex; flex-direction: column; gap: 6px; }
.bt-item .bt-card { flex: 1; }
.bt-inc { color: var(--vp-c-text-3); font-size: 12px; padding: 0 4px; }
</style>
