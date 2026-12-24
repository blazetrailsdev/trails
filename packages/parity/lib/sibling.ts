/**
 * What parity reads from two sibling packages. Trails runs `vendor:fetch` and the
 * comparers before `pnpm build` has written any `dist/`, so there they come from
 * source; an installed parity has only the published package beside it.
 */
import { existsSync } from "fs";

const sibling = async (source: string, published: string): Promise<unknown> => {
  const file = new URL(`../../${source}`, import.meta.url);
  return import(existsSync(file) ? file.href : published);
};

export const { SpellChecker } = (await sibling(
  "did-you-mean/lib/spell-checker.ts",
  "@blazetrails/did-you-mean",
)) as typeof import("../../did-you-mean/lib/spell-checker.js");

export const { PLURAL_PREDICATE_ALIAS_ROWS } = (await sibling(
  "ruby-compat/lib/symbol.ts",
  "@blazetrails/ruby-compat/symbol",
)) as typeof import("../../ruby-compat/lib/symbol.js");
