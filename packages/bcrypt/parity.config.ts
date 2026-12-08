import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  units: [{ name: "bcrypt", tsRoot: "packages/bcrypt/lib", testRoot: "packages/bcrypt/test/", privates: true }],
} satisfies PackageParityConfig;
