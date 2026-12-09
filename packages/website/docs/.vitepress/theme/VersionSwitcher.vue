<script setup>
import { computed, onMounted, ref } from "vue";
import { useData } from "vitepress";

// eslint-disable-next-line no-undef
const current = __DOCS_VERSION__;
// eslint-disable-next-line no-undef
const root = __DOCS_ROOT__;

const props = defineProps({ banner: { type: Boolean, default: false } });
const { page } = useData();
const versions = ref([]);

// versions.json is written by the Pages deploy, so a frozen archive still
// lists every release made after it.
onMounted(async () => {
  try {
    const res = await fetch(`${root}versions.json`, { cache: "no-cache" });
    if (res.ok) versions.value = await res.json();
  } catch {
    versions.value = [];
  }
});

const pagePath = computed(() =>
  page.value.relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, ""),
);

function href(version) {
  return `${root}${version ? `${version}/` : ""}${pagePath.value}${location.hash}`;
}

async function go(event) {
  const version = event.target.value;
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
  <div v-if="props.banner && current" class="bt-version-banner">
    You are reading the docs for <strong>{{ current }}</strong
    >. <a :href="`${root}${pagePath}`">View this page for the latest version</a>.
  </div>
  <label v-else-if="!props.banner && (current || versions.length)" class="bt-version">
    <span class="visually-hidden">Docs version</span>
    <select :value="current" @change="go">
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
  padding: 8px 16px;
  text-align: center;
  font-size: 14px;
  background: var(--vp-c-warning-soft);
  color: var(--vp-c-text-1);
}
.bt-version-banner a {
  color: var(--vp-c-brand-1);
  text-decoration: underline;
}
</style>
