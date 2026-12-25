import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [
    { name: "oauth2", version: "v2.1.0" },
    { name: "snaky_hash", version: "v2.0.9" },
    { name: "auth-sanitizer", version: "v0.2.7" },
  ],
  units: [
    { name: "oauth2", tsRoot: "packages/oauth2/lib", testRoot: "packages/oauth2/test/", testGlobs: ["packages/oauth2/test/{,strategy/,examples/,auth/sanitizer/}*.test.ts"], privates: true, extraSurface: "rowless", classPathSeats: true },
    { name: "snaky-hash", tsRoot: "packages/oauth2/lib/snaky-hash", testRoot: "packages/oauth2/test/snaky-hash/", testGlobs: ["packages/oauth2/test/snaky-hash/**/*.test.ts"], privates: true, extraSurface: "rowless", classPathSeats: true },
    { name: "auth-sanitizer", tsRoot: "packages/oauth2/lib/auth-sanitizer", testRoot: "packages/oauth2/test/auth-sanitizer/", testGlobs: ["packages/oauth2/test/auth-sanitizer/**/*.test.ts"], privates: true, extraSurface: "rowless", classPathSeats: true },
  ],
  exempt: { paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [{ pattern: "loader.rb", testFile: "loader_spec.rb", package: "auth-sanitizer", reason: "PERMANENT: loads an isolated copy of the constant tree; ES modules are already isolated (RFC 0413 § 1)." }],
} satisfies PackageParityConfig;
