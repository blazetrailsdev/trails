import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "web-push", tsRoot: "packages/web-push/lib", testRoot: "packages/web-push/test/" },
  ],
});
