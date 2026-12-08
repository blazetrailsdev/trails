import { definePackageParityConfig } from "../parity/lib/config.js";
import { LISTEN_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "listen", tsRoot: "packages/listen/lib", testRoot: "packages/listen/test/", privates: true },
  ],
  unportedFiles: [...LISTEN_UNPORTED_FILES],
});
