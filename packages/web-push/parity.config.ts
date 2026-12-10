import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "web-push", version: "v3.1.0" }],
  units: [{ name: "web-push", tsRoot: "packages/web-push/lib", testRoot: "packages/web-push/test/" }],
} satisfies PackageParityConfig;
