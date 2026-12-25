import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import { runtimeConfig } from "@blazetrails/browser-runtime/vite";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(
  mergeConfig(runtimeConfig("@blazetrails/browser-runtime > ", { blog: { root: resolve("..") } }), {
    build: {
      rollupOptions: { input: { index: resolve("index.html"), runtime: resolve("runtime.html") } },
    },
  }),
);
