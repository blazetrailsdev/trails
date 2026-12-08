import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rqrcode", tsRoot: "packages/rqrcode/lib", testRoot: "packages/rqrcode/test/" },
  ],
});
