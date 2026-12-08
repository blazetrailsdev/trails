import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "arel", tsRoot: "packages/arel/lib", testRoot: "packages/arel/test/", privates: true },
  ],
});
