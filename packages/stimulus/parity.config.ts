import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "stimulus-rails", tsRoot: "packages/stimulus/lib", testRoot: "packages/stimulus/test/", testGlobs: ["packages/stimulus/test/**/*.test.ts"] }],
} satisfies PackageParityConfig;
