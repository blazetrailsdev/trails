import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "solid_cache", version: "v1.0.10" }],
  units: [{ name: "solid-cache", tsRoot: "packages/solid-cache/lib", testRoot: "packages/solid-cache/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
