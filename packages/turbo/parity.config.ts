import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "turbo-rails", tsRoot: "packages/turbo/lib", testRoot: "packages/turbo/test/", testGlobs: ["packages/turbo/test/**/*.test.ts"] }],
} satisfies PackageParityConfig;
