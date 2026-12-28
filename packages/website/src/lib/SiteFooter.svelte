<script>
  import { REPO as repo } from "#lib/nav.ts";
</script>

<footer class="foot">
  <ul>
    <li><a href={repo}>Source</a></li>
    <li>Built by <a href="https://dean.is">Dean Marano</a></li>
    <li><a href="{repo}/blob/main/LICENSES.md">License</a></li>
  </ul>
  <p>trails is an independent TypeScript re-implementation of Ruby on Rails. The Rails trademarks are exclusively licensed to the Rails Foundation. Uses of ‘Rails’ and ‘Ruby on Rails’ in this website are for identification purposes only and do not imply an endorsement by or affiliation with Rails, the trademark owner, or the Rails Foundation.</p>
</footer>

<style>
  a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
  .foot { clip-path: polygon(0 4.5vw, 38% 0, 100% 1.5vw, 100% 100%, 0 100%); padding-top: calc(60px + 4.5vw) !important; }
  .foot { background: var(--bt-tint); padding: 60px 24px; font-size: 14px; text-align: center; }
  .foot ul { display: flex; justify-content: center; gap: 28px; list-style: none; margin: 0 0 12px; padding: 0; }
  .foot p { margin: 0; color: var(--bt-muted); }
  @media (max-width: 900px) {
    a { display: inline-block; padding: 4px 0; }
  }
</style>
