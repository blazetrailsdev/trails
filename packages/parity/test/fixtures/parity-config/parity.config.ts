import { defineParityConfig } from "@blazetrails/parity/config";

export default defineParityConfig({
  sources: [],
  conventions: {
    pathSegmentAliases: {},
    rubyFileTsOverrideGroups: [],
    tokenRenames: {},
    tsClassRenames: {},
    phraseRenames: {},
    rubyOnlyClasses: [],
    inheritanceSkipClasses: [],
    arityOverrideGroups: [],
    protocolDefinitionNames: [],
    skipGroups: [],
    scopedSkipGroups: [],
  },
  enrollment: {
    protocolDefinition: [],
    protocolCall: [],
    rubyCompatCalls: [],
    namingShape: [],
    callArgsNaming: [],
  },
  eslintManifestDir: "eslint",
  marks: {},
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
