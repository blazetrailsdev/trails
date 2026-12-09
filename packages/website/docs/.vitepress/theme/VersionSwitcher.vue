<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useData } from "vitepress";

const current = __DOCS_VERSION__;
const root = __DOCS_ROOT__;

const props = defineProps({ banner: { type: Boolean, default: false } });
const { page } = useData();
const versions = ref([]);
const bannerEl = ref(null);
let observer = null;

onMounted(async () => {
  if (bannerEl.value) {
    const style = document.documentElement.style;
    observer = new ResizeObserver(() =>
      style.setProperty("--vp-layout-top-height", `${bannerEl.value.offsetHeight}px`),
    );
    observer.observe(bannerEl.value);
  }
  try {
    const res = await fetch(`${root}versions.json`, { cache: "no-cache" });
    if (res.ok) versions.value = await res.json();
  } catch {
    versions.value = [];
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
  if (bannerEl.value) document.documentElement.style.removeProperty("--vp-layout-top-height");
});

const pagePath = computed(() =>
  page.value.relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, ""),
);

function href(version) {
  return `${root}${version ? `${version}/` : ""}${pagePath.value}${typeof location === "undefined" ? "" : location.hash}`;
}

async function go(version) {
  const target = href(version);
  try {
    const res = await fetch(target, { method: "HEAD" });
    location.href = res.ok ? target : `${root}${version ? `${version}/` : ""}`;
  } catch {
    location.href = target;
  }
}
</script>

<template>
  <div v-if="props.banner && current" ref="bannerEl" class="bt-version-banner">
    You are reading the docs for <strong>{{ current }}</strong
    >. <a :href="href('')" @click.prevent="go('')">View this page for the latest version</a>.
  </div>
  <label v-else-if="!props.banner && (current || versions.length)" class="bt-version">
    <span class="visually-hidden">Docs version</span>
    <select :value="current" @change="go($event.target.value)">
      <option value="">latest (main)</option>
      <option v-if="current && !versions.includes(current)" :value="current">{{ current }}</option>
      <option v-for="v in versions" :key="v" :value="v">{{ v }}</option>
    </select>
  </label>
</template>

<style>
.bt-version select {
  margin-left: 12px;
  padding: 2px 6px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font-size: 13px;
}
.bt-version-banner {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  z-index: 40;
  padding: 8px 16px;
  text-align: center;
  font-size: 14px;
  background: linear-gradient(var(--vp-c-warning-soft), var(--vp-c-warning-soft)), var(--vp-c-bg);
  color: var(--vp-c-text-1);
}
.bt-version-banner a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}
</style>
