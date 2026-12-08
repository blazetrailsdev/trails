import { definePackageParityConfig } from "../parity/lib/config.js";
import {
  ACTIVERECORD_UNPORTED_FILES,
  ACTIVERECORD_TEST_SUPPORT_UNPORTED_FILES,
} from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "activerecord", tsRoot: "packages/activerecord/lib", testRoot: "packages/activerecord/test/cases/", testGlobs: ["packages/activerecord/test/**/*.test.ts", "packages/activerecord/test/**/behaviors/*-behavior.ts"], privates: true },
    { name: "activerecord-test-support", tsRoot: "packages/activerecord/test/support" },
  ],
  unportedFiles: [...ACTIVERECORD_UNPORTED_FILES, ...ACTIVERECORD_TEST_SUPPORT_UNPORTED_FILES],
});
