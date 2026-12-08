import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "rack-session", tsRoot: "packages/rack-session/lib", testRoot: "packages/rack-session/test/", privates: true }],
} satisfies PackageParityConfig;
