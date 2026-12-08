import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "tzinfo", tsRoot: "packages/tzinfo/lib", testRoot: "packages/tzinfo/test/" },
  ],
});
