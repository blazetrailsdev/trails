import type { PackageParityConfig } from "../parity/lib/config.js";

const NOT_CALLED = "not called by activerecord";

export default {
  units: [{ name: "mysql2", tsRoot: "packages/mysql2/lib", testRoot: "packages/mysql2/test/", privates: true }],
  unportedFiles: [
    { pattern: "/em.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/field.rb", package: "mysql2", reason: NOT_CALLED },
    { pattern: "/mysql2.rb", package: "mysql2", reason: NOT_CALLED },
  ],
} satisfies PackageParityConfig;
