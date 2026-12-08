import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "jwt", tsRoot: "packages/jwt/lib", testRoot: "packages/jwt/test/" },
  ],
});
