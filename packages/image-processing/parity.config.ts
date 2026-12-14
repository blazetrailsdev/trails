import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "image_processing", version: "v1.14.0" }],
  units: [{ name: "image-processing", tsRoot: "packages/image-processing/lib", testRoot: "packages/image-processing/test/" }],
  exempt: { callArgsNaming: "CONVERGEABLE call-args-naming-enroll-zero-row-units" },
  unportedFiles: [
    {
      testFile: "/test_helper.rb",
      package: "image-processing",
      reason: "`test/test_helper.rb` reopens `Minitest::Test` for its fixture and similarity helpers; " + "it is support code, ported as `packages/image-processing/test/support/`, not a test file.",
    },
  ],
} satisfies PackageParityConfig;
