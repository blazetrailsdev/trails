---
title: Moved
sidebar: false
---

<script setup>
import { onMounted } from "vue";

const target = `${__DOCS_ROOT__}api/README`;
onMounted(() => window.location.replace(target));
</script>

# Moved

The package list is now the <a :href="target">API reference</a>.
