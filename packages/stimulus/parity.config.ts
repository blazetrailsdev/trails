import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "stimulus-rails", tsRoot: "packages/stimulus/lib", testRoot: "packages/stimulus/test/", testGlobs: ["packages/stimulus/test/**/*.test.ts"] },
  ],
});
