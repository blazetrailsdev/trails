import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack", tsRoot: "packages/rack/lib", testRoot: "packages/rack/test/", privates: true },
  ],
});
