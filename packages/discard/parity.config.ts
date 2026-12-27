import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "discard", version: "v2.0.0" }],
  units: [
    {
      name: "discard",
      tsRoot: "packages/discard/lib",
      testRoot: "packages/discard/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
