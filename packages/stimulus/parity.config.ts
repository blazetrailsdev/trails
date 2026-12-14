import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "stimulus-rails", version: "v1.3.4" }],
  units: [{ name: "stimulus-rails", tsRoot: "packages/stimulus/lib", testRoot: "packages/stimulus/test/", testGlobs: ["packages/stimulus/test/**/*.test.ts"] }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
