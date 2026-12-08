import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rqrcode-core", tsRoot: "packages/rqrcode-core/lib", testRoot: "packages/rqrcode-core/test/" },
  ],
});
