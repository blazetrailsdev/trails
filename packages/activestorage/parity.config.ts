import type { PackageParityConfig } from "../parity/lib/config.js";

const JAVASCRIPT_PACKAGE = "PERMANENT: tests the browser JavaScript, a non-goal of RFC 0209-activestorage-port (published upstream as @rails/activestorage).";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  marks: ["promise-count"],
  units: [{ name: "activestorage", tsRoot: "packages/activestorage/lib", testRoot: "packages/activestorage/test/", privates: true }],
  unportedFiles: [{ testFile: "javascript_package_test.rb", package: "activestorage", reason: JAVASCRIPT_PACKAGE }],
} satisfies PackageParityConfig;
