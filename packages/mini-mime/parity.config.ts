import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "mini_mime", version: "v1.1.5" }],
  units: [{ name: "mini-mime", tsRoot: "packages/mini-mime/lib", testRoot: "packages/mini-mime/test/", privates: true }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
