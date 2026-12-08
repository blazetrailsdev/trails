import { definePackageParityConfig } from "../parity/lib/config.js";
import { MYSQL2_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "mysql2", tsRoot: "packages/mysql2/lib", testRoot: "packages/mysql2/test/", privates: true },
  ],
  unportedFiles: [...MYSQL2_UNPORTED_FILES],
});
