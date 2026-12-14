import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "dalli", version: "v5.5.0" }],
  marks: ["arm-throw", "extra-surface-internal"],
  units: [{ name: "dalli", tsRoot: "packages/dalli/lib", testRoot: "packages/dalli/test/", privates: true }],
  exempt: {
    protocolDefinition: "CONVERGEABLE dalli-enroll-in-parity-gates-like-redis",
    protocolCall: "CONVERGEABLE dalli-enroll-in-parity-gates-like-redis",
    namingShape: "CONVERGEABLE dalli-enroll-in-parity-gates-like-redis",
    callArgsNaming: "CONVERGEABLE dalli-enroll-in-parity-gates-like-redis",
  },
} satisfies PackageParityConfig;
