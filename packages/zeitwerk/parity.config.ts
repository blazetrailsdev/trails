import { definePackageParityConfig } from "../parity/lib/config.js";
import { ZEITWERK_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "zeitwerk", tsRoot: "packages/zeitwerk/lib", testRoot: "packages/zeitwerk/test/", privates: true },
  ],
  unportedFiles: [...ZEITWERK_UNPORTED_FILES],
});
