import { definePackageParityConfig } from "../parity/lib/config.js";
import { ACTIONMAILBOX_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actionmailbox", tsRoot: "packages/actionmailbox/lib", testRoot: "packages/actionmailbox/test/", privates: true },
  ],
  unportedFiles: [...ACTIONMAILBOX_UNPORTED_FILES],
});
