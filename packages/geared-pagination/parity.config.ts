import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "geared_pagination", version: "v1.2.0" }],
  units: [{ name: "geared-pagination", tsRoot: "packages/geared-pagination/lib", testRoot: "packages/geared-pagination/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
