import { defineParityConfig, packageMarks } from "@blazetrails/parity/config";
import {
  HOOK_DEFINITION_NAMES,
  PROTOCOL_DEFINITION_NAMES,
  RUBY_SKIP_GROUPS,
} from "@blazetrails/parity/ruby-conventions";

const packages = [{ name: "connection-pool", tsRoot: "lib", testRoot: "test/", privates: true }];

export default defineParityConfig({
  sources: [
    {
      name: "connection_pool",
      origin: {
        type: "git",
        url: "https://github.com/mperham/connection_pool.git",
        ref: "v3.0.3",
      },
      packages: [
        {
          name: "connection-pool",
          libPath: "lib/connection_pool",
          libEntryFile: "lib/connection_pool.rb",
          testPath: "test",
        },
      ],
    },
  ],
  conventions: {
    pathSegmentAliases: {},
    rubyFileTsOverrideGroups: [],
    tokenRenames: { rb: "js" },
    tsClassRenames: {},
    phraseRenames: {},
    rubyOnlyClasses: [],
    inheritanceSkipClasses: [],
    arityOverrideGroups: [],
    protocolDefinitionNames: PROTOCOL_DEFINITION_NAMES,
    hookDefinitionNames: HOOK_DEFINITION_NAMES,
    skipGroups: RUBY_SKIP_GROUPS,
    scopedSkipGroups: [],
  },
  exempt: {},
  eslintManifestDir: "parity/eslint",
  hooks: { typecheck: ["node_modules/.bin/tsc", "--build"] },
  marks: packageMarks([{ units: packages }], import.meta.dirname),
  packages,
});
