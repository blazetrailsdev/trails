import { definePackageParityConfig } from "../parity/lib/config.js";
import { NOKOGIRI_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "nokogiri", tsRoot: "packages/nokogiri/lib", testRoot: "packages/nokogiri/test/", testGlobs: ["packages/nokogiri/test/**/*.test.ts"] },
  ],
  unportedFiles: [...NOKOGIRI_UNPORTED_FILES],
});
