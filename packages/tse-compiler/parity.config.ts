import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "erubi", tsRoot: "packages/tse-compiler/lib", testRoot: "packages/tse-compiler/test/", testGlobs: ["packages/tse-compiler/test/**/*.test.ts"] },
  ],
});
