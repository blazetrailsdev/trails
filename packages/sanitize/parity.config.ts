import type { PackageParityConfig } from "../parity/lib/config.js";

const FILES: [string, string[]][] = [
  ["sanitize-css", ["css.rb", "transformers/clean_css.rb"]],
  ["sanitize-transformers-and-entry", ["sanitize.rb", ...["cdata", "comment", "doctype", "element", "processing_instruction"].map((name) => `transformers/clean_${name}.rb`), "test_parser.rb"]],
  ["sanitize-css-tests", ["test_sanitize_css.rb", "test_clean_css.rb"]],
  ["sanitize-clean-element-tests", ["test_clean_element.rb", "test_clean_comment.rb", "test_clean_doctype.rb", "test_clean_processing_instruction.rb"]],
  ["sanitize-malicious-css-tests", ["test_malicious_css.rb"]],
  ["sanitize-malicious-html-tests", ["test_malicious_html.rb"]],
  ["sanitize-entry-and-transformer-tests", ["test_sanitize.rb", "test_transformers.rb"]],
];

export default {
  sources: [{ name: "sanitize", version: "v7.0.4" }],
  units: [{ name: "sanitize", tsRoot: "packages/sanitize/lib", testRoot: "packages/sanitize/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: FILES.flatMap(([story, files]) => files.map((file) => ({ ...(file.startsWith("test_") ? { testFile: file } : { pattern: file }), package: "sanitize", reason: `CONVERGEABLE ${story}` }))),
} satisfies PackageParityConfig;
