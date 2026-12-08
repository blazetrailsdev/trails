import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rake", tsRoot: "packages/rake/lib", testRoot: "packages/rake/test/", privates: true },
  ],
});
