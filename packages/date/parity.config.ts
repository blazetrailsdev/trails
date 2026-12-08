import { definePackageParityConfig } from "../parity/lib/config.js";
import { DATE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "date", tsRoot: "packages/date/lib", testRoot: "packages/date/test/" },
  ],
  unportedFiles: [...DATE_UNPORTED_FILES],
});
