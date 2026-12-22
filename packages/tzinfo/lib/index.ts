import { syncBuiltinLoader } from "@blazetrails/ruby-compat/fs-adapter";
import { include } from "@blazetrails/ruby-compat/include";
import { registerFeatureLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export * from "./tzinfo.js";

type Definition = (rbCObject: typeof TopLevel, rbInclude: typeof include) => void;

registerFeatureLoad("tzinfo/data", (feature) => {
  const { createRequire } = (syncBuiltinLoader()?.("node:module") ?? {}) as {
    createRequire?(url: string): {
      (id: string): { default: Definition };
      resolve?: unknown;
    };
  };
  const require = createRequire?.(import.meta.url);
  if (require?.resolve === undefined) return false;
  require(`@blazetrails/${feature}`).default(TopLevel, include);
  return true;
});
