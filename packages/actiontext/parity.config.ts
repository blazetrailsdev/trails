import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIONTEXT_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actiontext", tsRoot: "packages/actiontext/lib", testRoot: "packages/actiontext/test/", privates: true },
  ],
  unportedFiles: [...ACTIONTEXT_UNPORTED_FILES],
});
