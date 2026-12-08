import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "warden", tsRoot: "packages/warden/lib", testRoot: "packages/warden/test/", privates: true },
  ],
});
