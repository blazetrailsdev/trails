import { definePackageParityConfig } from "../parity/lib/config.js";
import {
  CRASS_UNPORTED_FILES,
  LOOFAH_UNPORTED_FILES,
  RAILS_HTML_SANITIZER_UNPORTED_FILES,
} from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rails-html-sanitizer", tsRoot: "packages/html-sanitizer/lib", testRoot: "packages/html-sanitizer/test/", testGlobs: ["packages/html-sanitizer/test/*.test.ts"] },
    { name: "loofah", tsRoot: "packages/html-sanitizer/lib/loofah", testRoot: "packages/html-sanitizer/test/loofah/", testGlobs: ["packages/html-sanitizer/test/loofah/**/*.test.ts"] },
    { name: "crass", tsRoot: "packages/html-sanitizer/lib/crass", testRoot: "packages/html-sanitizer/test/crass/", testGlobs: ["packages/html-sanitizer/test/crass/**/*.test.ts"] },
  ],
  unportedFiles: [
    ...CRASS_UNPORTED_FILES,
    ...LOOFAH_UNPORTED_FILES,
    ...RAILS_HTML_SANITIZER_UNPORTED_FILES,
  ],
});
