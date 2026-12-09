import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const system = process.env.TRAILS_SYSTEM_TESTS === "1";

export default defineConfig({
  test: {
    root: path("."),
    include: system ? ["test/system/**/*.test.ts"] : ["test/**/*.test.ts"],
    exclude: system ? [] : ["test/system/**"],
    globalSetup: ["test/global-setup.ts"],
    fileParallelism: false,
    testTimeout: system ? 60_000 : undefined,
    hookTimeout: system ? 60_000 : undefined,
    expect: system ? { poll: { timeout: 10_000 } } : undefined,
    server: { deps: { external: [/\/packages\//] } },
  },
});
