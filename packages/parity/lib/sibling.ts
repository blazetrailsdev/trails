import { existsSync } from "fs";

const sibling = async (source: string, published: string): Promise<unknown> => {
  const file = new URL(`../../${source}`, import.meta.url);
  return import(existsSync(file) ? file.href : published);
};

/**
 * did-you-mean's `SpellChecker`, from its source in trails, where `vendor:fetch`
 * runs before `pnpm build`, and from the published package elsewhere.
 */
export const { SpellChecker } = (await sibling(
  "did-you-mean/lib/spell-checker.ts",
  "@blazetrails/did-you-mean",
)) as typeof import("../../did-you-mean/lib/spell-checker.js");

/** ruby-compat's plural predicate aliases, resolved as {@link SpellChecker} is. */
export const { PLURAL_PREDICATE_ALIAS_ROWS } = (await sibling(
  "ruby-compat/lib/symbol.ts",
  "@blazetrails/ruby-compat/symbol",
)) as typeof import("../../ruby-compat/lib/symbol.js");
