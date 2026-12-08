import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIVEJOB_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "activejob", tsRoot: "packages/activejob/lib", testRoot: "packages/activejob/test/", privates: true },
  ],
  unportedFiles: [...ACTIVEJOB_UNPORTED_FILES],
});
