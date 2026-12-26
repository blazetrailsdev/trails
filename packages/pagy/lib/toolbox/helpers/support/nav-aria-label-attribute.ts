import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pagy } from "../../../pagy.js";

/** @internal */
export function navAriaLabelAttribute(
  this: Pagy,
  { ariaLabel = null }: { ariaLabel?: string | null } = {},
): string {
  if (ariaLabel == null || (ariaLabel as unknown) === false)
    ariaLabel = TopLevel.Pagy!.I18n.translate("pagy.aria_label.nav", { count: this._last });
  return `aria-label="${ariaLabel}"`;
}
