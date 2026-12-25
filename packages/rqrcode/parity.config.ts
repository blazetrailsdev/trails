import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rqrcode", version: "v3.2.0" }],
  units: [{ name: "rqrcode", tsRoot: "packages/rqrcode/lib", testRoot: "packages/rqrcode/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
