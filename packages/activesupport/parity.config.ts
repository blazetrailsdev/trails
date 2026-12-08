import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIVESUPPORT_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "activesupport", tsRoot: "packages/activesupport/lib", testRoot: "packages/activesupport/test/", privates: true },
  ],
  unportedFiles: [...ACTIVESUPPORT_UNPORTED_FILES],
});
