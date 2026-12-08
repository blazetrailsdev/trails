import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "fugit", tsRoot: "packages/fugit/lib", testRoot: "packages/fugit/test/" },
  ],
});
