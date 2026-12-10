---
title: Moved
sidebar: false
---

<script setup>
import { onMounted } from "vue";
import { useData } from "vitepress";

const { params } = useData();
const target = `${__DOCS_ROOT__}api/@blazetrails/${params.value.pkg}/README`;
onMounted(() => window.location.replace(target));
</script>

# Moved

This package's page is now part of the <a :href="target">API reference</a>.
