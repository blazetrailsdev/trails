import { definePackageParityConfig } from "../parity/lib/config.js";
import { CHUNKY_PNG_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "chunky-png", tsRoot: "packages/chunky-png/lib", testRoot: "packages/chunky-png/test/" },
  ],
  unportedFiles: [...CHUNKY_PNG_UNPORTED_FILES],
});
