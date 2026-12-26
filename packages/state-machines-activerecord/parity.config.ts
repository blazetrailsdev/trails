import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "state-machines-activerecord", version: "v0.305.0" }],
  units: [
    {
      name: "state-machines-activerecord",
      tsRoot: "packages/state-machines-activerecord/lib",
      testRoot: "packages/state-machines-activerecord/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
