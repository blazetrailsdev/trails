import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "actionmailer", tsRoot: "packages/actionmailer/lib", testRoot: "packages/actionmailer/test/", privates: true },
  ],
});
