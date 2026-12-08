import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "et-orbi", tsRoot: "packages/et-orbi/lib", testRoot: "packages/et-orbi/test/" },
  ],
});
