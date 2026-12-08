import { definePackageParityConfig } from "../parity/lib/config.js";

export default definePackageParityConfig({
  // prettier-ignore
  units: [
    { name: "msgpack", tsRoot: "packages/msgpack/lib", testRoot: "packages/msgpack/test/", privates: true },
  ],
});
