import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "state-machines-activemodel", version: "v0.300.0" }],
  units: [
    {
      name: "state-machines-activemodel",
      tsRoot: "packages/state-machines-activemodel/lib",
      testRoot: "packages/state-machines-activemodel/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
