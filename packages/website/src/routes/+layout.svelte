<script>
  import "../app.css";
  let { children } = $props();
</script>

<svelte:head>
  <title>BlazeTrails</title>
</svelte:head>

{@render children()}
