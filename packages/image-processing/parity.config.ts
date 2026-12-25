import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "image_processing", version: "v1.14.0" }],
  units: [{ name: "image-processing", tsRoot: "packages/image-processing/lib", testRoot: "packages/image-processing/test/" }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", paramNames: "CONVERGEABLE param-names-enroll-all", extraSurface: "CONVERGEABLE extra-surface-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    {
      testFile: "/test_helper.rb",
      package: "image-processing",
      reason: "`test/test_helper.rb` reopens `Minitest::Test` for its fixture and similarity helpers; " + "it is support code, ported as `packages/image-processing/test/support/`, not a test file.",
    },
  ],
} satisfies PackageParityConfig;
