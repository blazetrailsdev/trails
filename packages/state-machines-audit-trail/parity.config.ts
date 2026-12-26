import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "state-machines-audit-trail", version: "v4.1.0" }],
  units: [
    {
      name: "state-machines-audit-trail",
      tsRoot: "packages/state-machines-audit-trail/lib",
      testRoot: "packages/state-machines-audit-trail/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
