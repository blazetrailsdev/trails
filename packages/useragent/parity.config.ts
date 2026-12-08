import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "useragent", tsRoot: "packages/useragent/lib", testRoot: "packages/useragent/test/", privates: true },
  ],
});
