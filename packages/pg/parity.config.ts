import { definePackageParityConfig } from "../parity/lib/config.js";
import { PG_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "pg", tsRoot: "packages/pg/lib", testRoot: "packages/pg/test/", privates: true },
  ],
  unportedFiles: [...PG_UNPORTED_FILES],
});
