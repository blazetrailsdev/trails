import { definePackageParityConfig } from "../parity/lib/config.js";
import { RACK_CACHE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack-cache", tsRoot: "packages/rack-cache/lib", testRoot: "packages/rack-cache/test/", privates: true },
  ],
  unportedFiles: [...RACK_CACHE_UNPORTED_FILES],
});
