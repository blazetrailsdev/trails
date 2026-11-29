import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
import { runtimeConfig } from "@blazetrails/website/playground/vite-plugins";

const resolve = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(
  mergeConfig(runtimeConfig("@blazetrails/website > "), {
    build: {
      rollupOptions: { input: { index: resolve("index.html"), runtime: resolve("runtime.html") } },
    },
  }),
);
