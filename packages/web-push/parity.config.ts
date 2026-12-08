import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "web-push", tsRoot: "packages/web-push/lib", testRoot: "packages/web-push/test/" }],
} satisfies PackageParityConfig;
