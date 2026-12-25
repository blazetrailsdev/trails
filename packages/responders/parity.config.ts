import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "responders", version: "v3.2.1" }],
  units: [{ name: "responders", tsRoot: "packages/responders/lib", testRoot: "packages/responders/test/", extraSurface: "rowless", classPathSeats: true }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
