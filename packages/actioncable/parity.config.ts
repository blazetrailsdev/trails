import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIONCABLE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actioncable", tsRoot: "packages/actioncable/lib", testRoot: "packages/actioncable/test/", privates: true },
  ],
  unportedFiles: [...ACTIONCABLE_UNPORTED_FILES],
});
