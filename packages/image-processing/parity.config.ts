import { definePackageParityConfig } from "../parity/lib/config.js";
import { IMAGE_PROCESSING_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "image-processing", tsRoot: "packages/image-processing/lib", testRoot: "packages/image-processing/test/" },
  ],
  unportedFiles: [...IMAGE_PROCESSING_UNPORTED_FILES],
});
