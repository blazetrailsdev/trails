import { modelMacros } from "@blazetrails/activerecord-cli/type-virtualization";
import registrations from "virtual:trails-model-macros";

export {
  collectImportedBaseDescendants,
  remapLine,
  resolveAutoImports,
  virtualize,
} from "@blazetrails/activerecord-cli/type-virtualization";
export { parseSchemaTs } from "@blazetrails/activerecord-cli/schema-ts-parser";

/** The class macros the packages in an app's `package.json` register, as `trails build` finds them. */
export function registeredMacros(packageJson: string): ReturnType<typeof modelMacros> {
  const { dependencies, devDependencies } = JSON.parse(packageJson) as Record<string, object>;
  const names = Object.keys({ ...dependencies, ...devDependencies });
  return modelMacros(
    names.filter((name) => Object.hasOwn(registrations, name)).map((name) => registrations[name]),
  );
}
