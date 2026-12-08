import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "image-processing", tsRoot: "packages/image-processing/lib", testRoot: "packages/image-processing/test/" }],
  unportedFiles: [
    {
      testFile: "/test_helper.rb",
      package: "image-processing",
      reason: "`test/test_helper.rb` reopens `Minitest::Test` for its fixture and similarity helpers; " + "it is support code, ported as `packages/image-processing/test/support/`, not a test file.",
    },
  ],
} satisfies PackageParityConfig;
