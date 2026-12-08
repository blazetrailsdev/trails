import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "raabro", tsRoot: "packages/raabro/lib", testRoot: "packages/raabro/test/" },
  ],
});
