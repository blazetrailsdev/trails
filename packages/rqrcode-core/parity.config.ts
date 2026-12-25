import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rqrcode_core", version: "v2.1.0" }],
  units: [{ name: "rqrcode-core", tsRoot: "packages/rqrcode-core/lib", testRoot: "packages/rqrcode-core/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
