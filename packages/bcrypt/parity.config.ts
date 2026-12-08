import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "bcrypt", tsRoot: "packages/bcrypt/lib", testRoot: "packages/bcrypt/test/", privates: true },
  ],
});
