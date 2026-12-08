import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "vite-assets", tsRoot: "packages/vite-assets/lib", testRoot: "packages/vite-assets/test/", privates: true },
  ],
});
