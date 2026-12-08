import { definePackageParityConfig } from "../parity/lib/config.js";
import {
  ACTIONVIEW_UNPORTED_FILES,
  RAILS_DOM_TESTING_UNPORTED_FILES,
} from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actionview", tsRoot: "packages/actionview/lib", testRoot: "packages/actionview/test/", privates: true },
    { name: "rails-dom-testing", tsRoot: "packages/actionview/lib/rails-dom-testing", testRoot: "packages/actionview/test/rails-dom-testing/assertions/", testGlobs: ["packages/actionview/test/rails-dom-testing/**/*.test.ts"] },
  ],
  unportedFiles: [...ACTIONVIEW_UNPORTED_FILES, ...RAILS_DOM_TESTING_UNPORTED_FILES],
});
