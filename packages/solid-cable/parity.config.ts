import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "solid-cable", tsRoot: "packages/solid-cable/lib", testRoot: "packages/solid-cable/test/" },
  ],
});
