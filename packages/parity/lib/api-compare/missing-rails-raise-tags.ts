/**
 * The `@missingRailsRaise <ErrorClass> — PERMANENT|CONVERGEABLE <story-id>` JSDoc
 * tag: the receipt for a raise of the Ruby body whose class or message the port
 * does not throw.
 *
 * `<ErrorClass>` is the short name of the class Ruby raises (`KeyError`), however
 * the port spells its own. lint-raise-messages.ts drops a receipted raise from the
 * method's findings and reds on a receipt that explains none.
 *
 * One tag speaks for ONE raise, like `@inventedArm`, and a receipt carries no prose.
 *
 * Hard rules: no node:* imports, no process.* references, async fs.
 */

import type { JsdocOrigin } from "./missing-rails-call-tags.js";
import { suppressedNamesIn } from "./missing-rails-name-tags.js";

export const TAG = "@missingRailsRaise";

/** The error classes one JSDoc comment receipts, sorted, one entry per tag. */
export function missingRaisesIn(comment: string, origin?: JsdocOrigin): string[] {
  return suppressedNamesIn(comment, origin, TAG, false);
}
