import { defineParityConfig } from "@blazetrails/parity/config";

export default defineParityConfig({
  sources: [],
  conventions: { pathSegmentAliases: {} },
  enrollment: {
    protocolDefinition: [],
    protocolCall: [],
    rubyCompatCalls: [],
    namingShape: [],
    callArgsNaming: [],
  },
  packages: [
    {
      name: "fixture-gem",
      tsRoot: "packages/fixture-gem/lib",
      testRoot: "packages/fixture-gem/test/",
      rubyRoot: "vendor/fixture-gem/lib/fixture_gem",
      rubyNamespaces: ["fixturegem"],
    },
  ],
});
