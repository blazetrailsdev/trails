import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "pundit", version: "v2.5.2" }],
  units: [
    {
      name: "pundit",
      tsRoot: "packages/pundit/lib",
      testRoot: "packages/pundit/test/",
    },
  ],
} satisfies PackageParityConfig;
