import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "msgpack", version: "v1.8.0" }],
  marks: ["unexported"],
  units: [{ name: "msgpack", tsRoot: "packages/msgpack/lib", testRoot: "packages/msgpack/test/", privates: true }],
} satisfies PackageParityConfig;
