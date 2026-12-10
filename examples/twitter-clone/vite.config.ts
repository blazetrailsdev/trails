/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { trailsPlugin } from "@blazetrails/vite-server-trails";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [trailsPlugin()],
  test: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    include: ["test/**/*.test.ts"],
    exclude: ["test/{system,dummy,fixtures}/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    fileParallelism: false,
    server: { deps: { external: [/\/packages\//] } },
  },
});
