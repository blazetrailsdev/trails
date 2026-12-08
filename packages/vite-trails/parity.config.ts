import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "vite-trails", tsRoot: "packages/vite-trails/lib", testRoot: "packages/vite-trails/test/", privates: true },
  ],
});
