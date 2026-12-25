import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "stimulus-rails", version: "v1.3.4" }],
  units: [{ name: "stimulus-rails", tsRoot: "packages/stimulus/lib", testRoot: "packages/stimulus/test/", testGlobs: ["packages/stimulus/test/**/*.test.ts"] }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
