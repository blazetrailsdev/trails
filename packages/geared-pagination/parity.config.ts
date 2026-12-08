import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "geared-pagination", tsRoot: "packages/geared-pagination/lib", testRoot: "packages/geared-pagination/test/" },
  ],
});
