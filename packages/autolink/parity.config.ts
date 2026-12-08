import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "autolink", tsRoot: "packages/autolink/lib", testRoot: "packages/autolink/test/" },
  ],
});
