import { definePackageParityConfig } from "../parity/lib/config.js";
import { TRAILTIES_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "trailties", tsRoot: "packages/trailties/lib", testRoot: "packages/trailties/test/", privates: true },
  ],
  unportedFiles: [...TRAILTIES_UNPORTED_FILES],
});
