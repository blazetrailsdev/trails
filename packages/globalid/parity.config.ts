import { definePackageParityConfig } from "../parity/lib/config.js";
import { GLOBALID_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "globalid", tsRoot: "packages/globalid/lib", testRoot: "packages/globalid/test/", privates: true },
  ],
  unportedFiles: [...GLOBALID_UNPORTED_FILES],
});
