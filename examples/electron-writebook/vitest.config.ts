import { fileURLToPath } from "node:url";
import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [trailsPlugin()],
  test: {
    root: path("."),
    include: process.env.TRAILS_SYSTEM_TESTS
      ? ["test/system/**/*.system.test.ts"]
      : ["test/**/*.test.ts"],
    exclude: process.env.TRAILS_SYSTEM_TESTS ? [] : ["test/system/**"],
    globalSetup: ["test/global-setup.ts"],
    testTimeout: process.env.TRAILS_SYSTEM_TESTS ? undefined : 0,
    hookTimeout: process.env.TRAILS_SYSTEM_TESTS ? 60_000 : 0,
    server: { deps: { external: [/\/packages\//] } },
  },
});
