import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "paper-trail", version: "v17.0.1" }],
  unportedFiles: [
    {
      pattern: "frameworks/cucumber.rb",
      package: "paper-trail",
      reason: "PERMANENT: Cucumber's Ruby `World` / `Before` hooks have no trails counterpart; the test helpers ship for Vitest (RFC 0415).",
    },
  ],
  units: [
    {
      name: "paper-trail",
      tsRoot: "packages/paper-trail/lib",
      testRoot: "packages/paper-trail/test/",
      privates: true,
      extraSurface: "rowless",
    },
  ],
  exempt: { hookDefinition: "CONVERGEABLE hook-definitions-scored-in-the-gem-units", paramNames: "CONVERGEABLE param-names-enroll-all", inlinedFromBucket: "CONVERGEABLE inlined-from-bucket-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    rubyFileTsOverrideGroups: [
      {
        reason: "The RSpec helpers are ported to Vitest, the test runner trails apps use (RFC 0415).",
        files: {
          "paper-trail:frameworks/rspec.rb": "frameworks/vitest.ts",
          "paper-trail:frameworks/rspec/helpers.rb": "frameworks/vitest/helpers.ts",
        },
      },
    ],
  },
} satisfies PackageParityConfig;
