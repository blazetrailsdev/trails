import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "jbuilder", tsRoot: "packages/jbuilder/lib", testRoot: "packages/jbuilder/test/" },
  ],
});
