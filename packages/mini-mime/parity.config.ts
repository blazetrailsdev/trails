import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "mini-mime", tsRoot: "packages/mini-mime/lib", testRoot: "packages/mini-mime/test/", privates: true },
  ],
});
