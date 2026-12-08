import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "builder", tsRoot: "packages/builder/lib", testRoot: "packages/builder/test/" },
  ],
});
