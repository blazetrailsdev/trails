import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rqrcode_core", version: "v2.1.0" }],
  units: [{ name: "rqrcode-core", tsRoot: "packages/rqrcode-core/lib", testRoot: "packages/rqrcode-core/test/" }],
} satisfies PackageParityConfig;
