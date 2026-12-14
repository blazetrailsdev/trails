import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "bcrypt-ruby", version: "v3.1.20" }],
  units: [{ name: "bcrypt", tsRoot: "packages/bcrypt/lib", testRoot: "packages/bcrypt/test/", privates: true }],
} satisfies PackageParityConfig;
