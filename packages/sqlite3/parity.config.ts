import { definePackageParityConfig } from "../parity/lib/config.js";
import { SQLITE3_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "sqlite3", tsRoot: "packages/sqlite3/lib", testGlobs: ["packages/sqlite3/test/**/*.test.ts", "packages/sqlite3/test/**/behaviors/*-behavior.ts"], privates: true },
  ],
  unportedFiles: [...SQLITE3_UNPORTED_FILES],
});
