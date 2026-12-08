import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "marcel", tsRoot: "packages/marcel/lib", testRoot: "packages/marcel/test/" },
  ],
});
