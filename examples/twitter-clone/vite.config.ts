/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [trailsPlugin()],
  test: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    include: ["test/**/*.test.ts"],
    exclude: ["test/{system,dummy,fixtures}/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    testTimeout: 0,
    hookTimeout: 0,
    server: { deps: { external: [/\/packages\//] } },
  },
});
