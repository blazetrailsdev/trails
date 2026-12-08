import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "turbo-rails", tsRoot: "packages/turbo/lib", testRoot: "packages/turbo/test/", testGlobs: ["packages/turbo/test/**/*.test.ts"] },
  ],
});
