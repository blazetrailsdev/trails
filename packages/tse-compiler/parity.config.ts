import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "erubi", version: "1.13.1" }],
  units: [{ name: "erubi", tsRoot: "packages/tse-compiler/lib", testRoot: "packages/tse-compiler/test/", testGlobs: ["packages/tse-compiler/test/**/*.test.ts"] }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
