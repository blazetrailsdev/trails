import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

export const IMAGE_PROCESSING_UNPORTED_FILES: UnportedFile[] = [
  {
    testFile: "/test_helper.rb",
    package: "image-processing",
    reason:
      "`test/test_helper.rb` reopens `Minitest::Test` for its fixture and similarity helpers; " +
      "it is support code, ported as `packages/image-processing/test/support/`, not a test file.",
  },
];
