import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "solid-cache", tsRoot: "packages/solid-cache/lib", testRoot: "packages/solid-cache/test/" },
  ],
});
