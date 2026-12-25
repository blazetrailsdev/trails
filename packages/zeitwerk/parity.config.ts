import type { PackageParityConfig } from "../parity/lib/config.js";

const reason = 'Ruby packaging surface: trails packages are npm packages, and `Registry.loaderForPackage` reads a `package.json` (RFC 0213 § "Non-goals", owner decision on trails#9619). PERMANENT.';

export default {
  sources: [{ name: "zeitwerk", version: "v2.8.1" }],
  units: [{ name: "zeitwerk", tsRoot: "packages/zeitwerk/lib", testRoot: "packages/zeitwerk/test/", privates: true, extraSurface: "rowless", classPathSeats: true }],
  exempt: { armThrow: "CONVERGEABLE arm-throw-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  unportedFiles: [
    { package: "zeitwerk", pattern: "/gem_loader.rb", reason },
    { package: "zeitwerk", pattern: "/gem_inflector.rb", reason },
    { package: "zeitwerk", testFile: "/test_gem_inflector.rb", reason },
    { package: "zeitwerk", testFile: "/test_for_gem.rb", reason },
    { package: "zeitwerk", testFile: "/test_for_gem_extension.rb", reason },
  ],
} satisfies PackageParityConfig;
