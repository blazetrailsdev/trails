import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Options, Pagy } from "../../pagy.js";
import type { ALambda } from "./support/a-lambda.js";

type AnchorArgs = [a?: ALambda | Options | null, options?: Options];

export function previousTag(this: Pagy & NumericHelpers, ...args: AnchorArgs): string {
  return this.anchorTagFor("previous", ...args);
}

export function nextTag(this: Pagy, ...args: AnchorArgs): string {
  return this.anchorTagFor("next", ...args);
}

/** @internal */
export function anchorTagFor(
  this: Pagy,
  which: "previous" | "next",
  a: ALambda | Options | null = null,
  options: Options = {},
): string {
  if (a != null && (a as unknown) !== false && typeof a !== "function") {
    options = a;
    a = null;
  }
  const {
    text = TopLevel.Pagy!.I18n.translate(`pagy.${which}`),
    ariaLabel = TopLevel.Pagy!.I18n.translate(`pagy.aria_label.${which}`),
    ...rest
  } = options;
  const page = (this as unknown as Record<string, unknown>)[which];
  if (page == null || page === false) {
    return `<a role="link" aria-disabled="true" aria-label="${ariaLabel as string}">${text as string}</a>`;
  }

  return (a != null && (a as unknown) !== false ? (a as ALambda) : this.aLambda(rest))(
    page,
    text as string,
    { ariaLabel: ariaLabel as string },
  );
}
