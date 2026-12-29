import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "sanitize", version: "v7.0.4" }],
  units: [{ name: "sanitize", tsRoot: "packages/sanitize/lib", testRoot: "packages/sanitize/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
