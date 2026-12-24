import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rack-session", version: "v2.1.2" }],
  units: [{ name: "rack-session", tsRoot: "packages/rack-session/lib", testRoot: "packages/rack-session/test/", privates: true }],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units" },
} satisfies PackageParityConfig;
