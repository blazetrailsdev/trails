import type { PackageParityConfig } from "../../../../packages/parity/lib/config.js";

export default {
  sources: [{ name: "kredis", version: "v1.8.0" }],
  units: [
    {
      name: "kredis",
      tsRoot: "examples/chat/packages/kredis/lib",
      testRoot: "examples/chat/packages/kredis/test/",
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
