import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

const NOT_YET_PORTED = "No TS test file, under any name, ports a test of this Ruby file yet.";

export const CRASS_UNPORTED_FILES: UnportedFile[] = [
  { testFile: "/test_crass.rb", package: "crass", reason: NOT_YET_PORTED },
  { testFile: "/test_serialization.rb", package: "crass", reason: NOT_YET_PORTED },
];

export const LOOFAH_UNPORTED_FILES: UnportedFile[] = [
  { testFile: "/html5/test_sanitizer.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/integration/test_helpers.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/integration/test_html.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/integration/test_xml.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/unit/test_api.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/unit/test_encoding.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/unit/test_helpers.rb", package: "loofah", reason: NOT_YET_PORTED },
  { testFile: "/unit/test_scrubber.rb", package: "loofah", reason: NOT_YET_PORTED },
];

export const RAILS_HTML_SANITIZER_UNPORTED_FILES: UnportedFile[] = [
  { testFile: "/scrubbers_test.rb", package: "rails-html-sanitizer", reason: NOT_YET_PORTED },
];
