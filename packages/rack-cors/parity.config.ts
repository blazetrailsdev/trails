import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack-cors", tsRoot: "packages/rack-cors/lib", testRoot: "packages/rack-cors/test/", privates: true },
  ],
});
