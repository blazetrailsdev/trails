import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "chronic", tsRoot: "packages/chronic/lib", testRoot: "packages/chronic/test/" },
  ],
});
