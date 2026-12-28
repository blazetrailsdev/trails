<script>
  const installs = {
    npm: "npm install -g @blazetrails/trailties && trails new blog",
    pnpm: "pnpm add -g @blazetrails/trailties && trails new blog",
    bun: "bun add -g @blazetrails/trailties && trails new blog",
  };
  let pm = $state("npm");
  let copied = $state(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(installs[pm]);
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

<div class="install">
  <div class="pms">
    {#each Object.keys(installs) as k}
      <button aria-pressed={pm === k} onclick={() => ((pm = k), (copied = false))}>{k}</button>
    {/each}
  </div>
  <div class="cmd">
    <code><span class="prompt">$</span> {installs[pm]}</code>
    <button class="copy" onclick={copy}>{copied ? "Copied" : "Copy"}</button>
  </div>
</div>

<style>
  .install { max-width: 760px; margin: 56px auto 0; text-align: left; }
  .pms { display: flex; gap: 4px; }
  .pms button { font: 600 14px var(--bt-font-mono); color: var(--bt-text); background: none; border: 0; padding: 8px 14px; border-radius: 6px 6px 0 0; cursor: pointer; }
  .pms button[aria-pressed="true"] { background: var(--bt-ink); color: #fff; }
  :global(html.dark) .pms button[aria-pressed="true"], :global(html.dark) .cmd { background: var(--bt-code-bg); }
  :global(html.dark) .copy { background: var(--bt-code-bar); }
  .cmd { display: flex; align-items: center; gap: 16px; background: var(--bt-ink); color: #fbf1e4; border-radius: 0 8px 8px 8px; padding: 18px 20px; }
  .cmd code { flex: 1; font: 16px var(--bt-font-mono); color: #fbf1e4; background: none; border: 0; padding: 0; overflow-x: auto; white-space: nowrap; }
  .prompt { color: var(--bt-mango); margin-right: 6px; }
  .copy { font: 600 13px var(--bt-font-sans); background: #3a2a1f; color: #fff; border: 0; border-radius: 5px; padding: 6px 12px; cursor: pointer; }
</style>
