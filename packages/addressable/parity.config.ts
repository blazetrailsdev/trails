import { definePackageParityConfig } from "../parity/lib/config.js";
import { ADDRESSABLE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "addressable", tsRoot: "packages/addressable/lib", testRoot: "packages/addressable/test/" },
  ],
  unportedFiles: [...ADDRESSABLE_UNPORTED_FILES],
});
