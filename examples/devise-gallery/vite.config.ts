/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  test: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    fileParallelism: false,
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    server: { deps: { external: [/\/packages\//] } },
  },
});
