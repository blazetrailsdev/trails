import { fileURLToPath } from "node:url";
import { trailsPlugin } from "@blazetrails/vite-plugin-trails";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const system = process.env.TRAILS_SYSTEM_TESTS === "1";
const redis = process.env.TRAILS_REDIS_TESTS === "1";
const browser = system || redis;

export default defineConfig({
  plugins: [trailsPlugin()],
  test: {
    root: path("."),
    include: system
      ? ["test/system/**/*.test.ts"]
      : redis
        ? ["test/redis/**/*.test.ts"]
        : ["test/**/*.test.ts"],
    exclude: browser ? [] : ["test/system/**", "test/redis/**"],
    globalSetup: redis ? [] : ["test/global-setup.ts"],
    setupFiles: ["@blazetrails/vitest-matchers/setup"],
    fileParallelism: false,
    testTimeout: browser ? 60_000 : undefined,
    hookTimeout: browser ? 60_000 : undefined,
    expect: browser ? { poll: { timeout: 10_000 } } : undefined,
    server: { deps: { external: [/\/packages\//] } },
  },
});
