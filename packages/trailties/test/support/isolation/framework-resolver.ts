import { registerHooks } from "node:module";

const parentURL = new URL("../../../package.json", import.meta.url).href;

/** @noRailsEquivalent PERMANENT */
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith("@blazetrails/")) {
        return nextResolve(specifier, { ...context, parentURL });
      }
      if (/^\.{0,2}\/.*\.js$/.test(specifier)) {
        return nextResolve(specifier.replace(/\.js$/, ".ts"), context);
      }
      throw error;
    }
  },
});
