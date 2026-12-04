import { defineParityConfig } from "@blazetrails/parity/config";

export default defineParityConfig({
  sources: [],
  packages: [
    {
      name: "fixture-gem",
      tsRoot: "packages/fixture-gem/lib",
      rubyRoot: "vendor/fixture_gem/lib",
      namespaces: ["FixtureGem"],
      registerDir: "packages/fixture-gem/parity",
      testRoot: "packages/fixture-gem/test/",
    },
  ],
});
