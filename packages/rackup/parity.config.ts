import { definePackageParityConfig } from "../parity/lib/config.js";
import { RACKUP_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rackup", tsRoot: "packages/rackup/lib", testRoot: "packages/rackup/test/", privates: true },
  ],
  unportedFiles: [...RACKUP_UNPORTED_FILES],
});
