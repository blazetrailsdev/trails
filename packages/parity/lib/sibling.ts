import { sibling } from "@blazetrails/app-parity/sibling";

/**
 * did-you-mean's `SpellChecker`, from its source in trails, where `vendor:fetch`
 * runs before `pnpm build`, and from the published package elsewhere.
 */
export const { SpellChecker } = (await sibling(
  "did-you-mean/lib/spell-checker.ts",
  "@blazetrails/did-you-mean",
)) as typeof import("../../did-you-mean/lib/spell-checker.js");
