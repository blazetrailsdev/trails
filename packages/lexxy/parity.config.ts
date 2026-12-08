import { definePackageParityConfig } from "../parity/lib/config.js";
import { LEXXY_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "lexxy", tsRoot: "packages/lexxy/lib", testRoot: "packages/lexxy/test/" },
  ],
  unportedFiles: [...LEXXY_UNPORTED_FILES],
});
