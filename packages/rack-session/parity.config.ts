import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "rack-session", tsRoot: "packages/rack-session/lib", testRoot: "packages/rack-session/test/", privates: true },
  ],
});
