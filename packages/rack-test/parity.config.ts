import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack-test", tsRoot: "packages/rack-test/lib", testRoot: "packages/rack-test/test/", privates: true },
  ],
});
