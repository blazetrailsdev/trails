import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails_autolink", version: "v1.1.8" }],
  marks: ["extra-surface-internal"],
  units: [{ name: "autolink", tsRoot: "packages/autolink/lib", testRoot: "packages/autolink/test/" }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
