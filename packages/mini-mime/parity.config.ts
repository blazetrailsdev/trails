import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "mini-mime", tsRoot: "packages/mini-mime/lib", testRoot: "packages/mini-mime/test/", privates: true }],
} satisfies PackageParityConfig;
