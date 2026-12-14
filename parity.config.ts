import {
  checkPackageSources,
  defineParityConfig,
  loadPackageParityConfigs,
  mergePackageConventions,
  packageExemptions,
  packageMarks,
} from "@blazetrails/parity/config";
import {
  INHERITANCE_SKIP_CLASSES,
  PHRASE_RENAMES,
  PROTOCOL_DEFINITION_NAMES,
  SCOPED_SKIP_GROUPS,
  SKIP_GROUPS,
  TOKEN_RENAMES,
  TS_CLASS_RENAMES,
} from "./parity/conventions.js";
import { SOURCES } from "./vendor/sources.js";

const packageConfigs = await loadPackageParityConfigs(import.meta.dirname);
checkPackageSources(SOURCES, packageConfigs);

export default defineParityConfig({
  sources: SOURCES,
  eslintManifestDir: "packages/parity/eslint",
  packages: packageConfigs.flatMap((c) => c.units),
  marks: packageMarks(packageConfigs, import.meta.dirname),
  conventions: mergePackageConventions(
    {
      pathSegmentAliases: { yarn: "pnpm", railtie: "trailtie", railties: "trailties" },
      rubyFileTsOverrideGroups: [],
      tokenRenames: TOKEN_RENAMES,
      tsClassRenames: TS_CLASS_RENAMES,
      phraseRenames: PHRASE_RENAMES,
      rubyOnlyClasses: [],
      inheritanceSkipClasses: INHERITANCE_SKIP_CLASSES,
      arityOverrideGroups: [],
      protocolDefinitionNames: PROTOCOL_DEFINITION_NAMES,
      skipGroups: SKIP_GROUPS,
      scopedSkipGroups: SCOPED_SKIP_GROUPS,
    },
    packageConfigs,
  ),
  exempt: packageExemptions(packageConfigs),
});
