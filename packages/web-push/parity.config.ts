import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "web-push", version: "v3.1.0" }],
  units: [{ name: "web-push", tsRoot: "packages/web-push/lib", testRoot: "packages/web-push/test/", classPathSeats: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
