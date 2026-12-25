import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mini_mime", version: "v1.1.5" }],
  units: [{ name: "mini-mime", tsRoot: "packages/mini-mime/lib", testRoot: "packages/mini-mime/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
