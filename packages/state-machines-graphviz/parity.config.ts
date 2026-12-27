import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "state-machines-graphviz", version: "v0.3.0" }],
  units: [
    {
      name: "state-machines-graphviz",
      tsRoot: "packages/state-machines-graphviz/lib",
      testRoot: "packages/state-machines-graphviz/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
