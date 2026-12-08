import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "activemodel", tsRoot: "packages/activemodel/lib", testRoot: "packages/activemodel/test/", privates: true },
  ],
});
