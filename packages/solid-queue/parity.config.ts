import { definePackageParityConfig } from "../parity/lib/config.js";
import { SOLID_QUEUE_UNPORTED_FILES } from "./parity/unported-files.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "solid-queue", tsRoot: "packages/solid-queue/lib", testRoot: "packages/solid-queue/test/" },
  ],
  unportedFiles: [...SOLID_QUEUE_UNPORTED_FILES],
});
