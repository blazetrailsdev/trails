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
    hookDefinitionNames: [],
    skipGroups: [],
    scopedSkipGroups: [],
  },
  exempt: {},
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
