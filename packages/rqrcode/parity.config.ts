import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rqrcode", version: "v3.2.0" }],
  units: [{ name: "rqrcode", tsRoot: "packages/rqrcode/lib", testRoot: "packages/rqrcode/test/" }],
} satisfies PackageParityConfig;
