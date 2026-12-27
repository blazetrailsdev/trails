import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "omniauth-gitlab", version: "v4.2.0" }],
  units: [
    {
      name: "omniauth-gitlab",
      tsRoot: "packages/omniauth-gitlab/lib/omniauth",
      testRoot: "packages/omniauth-gitlab/test/",
      testGlobs: ["packages/omniauth-gitlab/test/omniauth/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
} satisfies PackageParityConfig;
