import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-cors", version: "v3.0.0" }],
  units: [{ name: "rack-cors", tsRoot: "packages/rack-cors/lib", testRoot: "packages/rack-cors/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
