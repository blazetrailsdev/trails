import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "erubi", version: "1.13.1" }],
  marks: ["unexported"],
  units: [{ name: "erubi", tsRoot: "packages/tse-compiler/lib", testRoot: "packages/tse-compiler/test/", testGlobs: ["packages/tse-compiler/test/**/*.test.ts"] }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
} satisfies PackageParityConfig;
