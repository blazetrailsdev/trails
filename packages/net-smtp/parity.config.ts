import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "net-smtp", tsRoot: "packages/net-smtp/lib", testRoot: "packages/net-smtp/test/", privates: true },
  ],
});
