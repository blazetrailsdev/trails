import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack-proxy", tsRoot: "packages/rack-proxy/lib", testRoot: "packages/rack-proxy/test/", privates: true },
  ],
});
