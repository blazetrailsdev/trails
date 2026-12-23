import type { PackageParityConfig } from "../parity/lib/config.js";

const NOT_YET_PORTED = "No TS test file, under any name, ports a test of this Ruby file yet.";

export default {
  sources: [
    { name: "rails-html-sanitizer", version: "v1.7.2" },
    { name: "loofah", version: "v2.25.3" },
    { name: "crass", version: "v1.0.10" },
  ],
  units: [
    { name: "rails-html-sanitizer", tsRoot: "packages/html-sanitizer/lib", testRoot: "packages/html-sanitizer/test/", testGlobs: ["packages/html-sanitizer/test/*.test.ts"] },
    { name: "loofah", tsRoot: "packages/html-sanitizer/lib/loofah", testRoot: "packages/html-sanitizer/test/loofah/", testGlobs: ["packages/html-sanitizer/test/loofah/**/*.test.ts"] },
    { name: "crass", tsRoot: "packages/html-sanitizer/lib/crass", testRoot: "packages/html-sanitizer/test/crass/", testGlobs: ["packages/html-sanitizer/test/crass/**/*.test.ts"] },
  ],
  unportedFiles: [
    { testFile: "/test_crass.rb", package: "crass", reason: NOT_YET_PORTED },
    { testFile: "/test_parser_depth.rb", package: "crass", reason: NOT_YET_PORTED },
    { testFile: "/test_tokenizer_bad_url.rb", package: "crass", reason: NOT_YET_PORTED },
    { testFile: "/test_tokenizer_comments.rb", package: "crass", reason: NOT_YET_PORTED },
    { testFile: "/test_tokenizer_unicode.rb", package: "crass", reason: NOT_YET_PORTED },
    { testFile: "/html5/test_sanitizer.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/integration/test_helpers.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/integration/test_html.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/integration/test_xml.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/unit/test_api.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/unit/test_encoding.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/unit/test_helpers.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/unit/test_scrubber.rb", package: "loofah", reason: NOT_YET_PORTED },
    { testFile: "/scrubbers_test.rb", package: "rails-html-sanitizer", reason: NOT_YET_PORTED },
  ],
} satisfies PackageParityConfig;
