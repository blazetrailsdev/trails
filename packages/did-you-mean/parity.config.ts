import { definePackageParityConfig } from "../parity/lib/config.js";
import { DID_YOU_MEAN_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "did-you-mean", tsRoot: "packages/did-you-mean/lib", testRoot: "packages/did-you-mean/test/", privates: true },
  ],
  unportedFiles: [...DID_YOU_MEAN_UNPORTED_FILES],
});
