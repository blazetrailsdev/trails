import { modelMacros } from "@blazetrails/activerecord-cli/type-virtualization";
import urls from "virtual:trails-model-macros";

export {
  collectImportedBaseDescendants,
  remapLine,
  resolveAutoImports,
  virtualize,
} from "@blazetrails/activerecord-cli/type-virtualization";
export { parseSchemaTs } from "@blazetrails/activerecord-cli/schema-ts-parser";

/** The class macros these packages register, as `trails build` finds them. Loads only their modules. */
export async function registeredMacros(
  names: readonly string[],
): Promise<ReturnType<typeof modelMacros>> {
  const registered = names.filter((name) => Object.hasOwn(urls, name));
  return modelMacros(
    await Promise.all(registered.map((name) => import(/* @vite-ignore */ urls[name]))),
  );
}
