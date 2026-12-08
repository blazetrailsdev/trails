import { definePackageParityConfig } from "../parity/lib/config.js";
import { THOR_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "thor", tsRoot: "packages/thor/lib", testRoot: "packages/thor/test/", privates: true },
  ],
  unportedFiles: [...THOR_UNPORTED_FILES],
});
