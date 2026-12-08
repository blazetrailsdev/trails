import { definePackageParityConfig } from "../parity/lib/config.js";
import { I18N_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "i18n", tsRoot: "packages/i18n/lib", testRoot: "packages/i18n/test/", privates: true },
  ],
  unportedFiles: [...I18N_UNPORTED_FILES],
});
