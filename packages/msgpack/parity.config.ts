import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "msgpack", tsRoot: "packages/msgpack/lib", testRoot: "packages/msgpack/test/", privates: true }],
} satisfies PackageParityConfig;
