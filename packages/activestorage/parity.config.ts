import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIVESTORAGE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "activestorage", tsRoot: "packages/activestorage/lib", testRoot: "packages/activestorage/test/", privates: true },
  ],
  unportedFiles: [...ACTIVESTORAGE_UNPORTED_FILES],
});
