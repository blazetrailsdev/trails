import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mail", version: "2.9.0" }],
  units: [{ name: "mail", tsRoot: "packages/mail/lib", testRoot: "packages/mail/test/", privates: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
} satisfies PackageParityConfig;
