import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "geared_pagination", version: "v1.2.0" }],
  units: [{ name: "geared-pagination", tsRoot: "packages/geared-pagination/lib", testRoot: "packages/geared-pagination/test/" }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
