import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "orm-adapter", tsRoot: "packages/orm-adapter/lib", testRoot: "packages/orm-adapter/test/" },
  ],
});
