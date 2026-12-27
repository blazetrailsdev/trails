import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-entra-id", version: "ba24e3d40f489a6eee158d91d604949d7e9e3847" }],
  units: [
    {
      name: "omniauth-entra-id",
      tsRoot: "packages/omniauth-entra-id/lib/omniauth",
      testRoot: "packages/omniauth-entra-id/test/",
      testGlobs: ["packages/omniauth-entra-id/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
