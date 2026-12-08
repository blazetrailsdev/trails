import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rqrcode-core", tsRoot: "packages/rqrcode-core/lib", testRoot: "packages/rqrcode-core/test/" }],
} satisfies PackageParityConfig;
