import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "responders", tsRoot: "packages/responders/lib", testRoot: "packages/responders/test/" },
  ],
});
