import { definePackageParityConfig } from "../parity/lib/config.js";
import { RACC_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "racc", tsRoot: "packages/ruby-compat/lib/racc", testRoot: "packages/ruby-compat/test/racc/", testGlobs: ["packages/ruby-compat/test/racc/**/*.test.ts"] },
    { name: "ruby-compat", tsRoot: "packages/ruby-compat/lib", testRoot: "packages/ruby-compat/test/" },
  ],
  unportedFiles: [...RACC_UNPORTED_FILES],
});
