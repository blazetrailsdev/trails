import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "mail", tsRoot: "packages/mail/lib", testRoot: "packages/mail/test/", privates: true },
  ],
});
