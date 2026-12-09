import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pagy } from "../../../pagy.js";
import type { ALambda } from "../support/a-lambda.js";

/** @internal */
export function bootstrapHtmlFor(this: Pagy, which: "previous" | "next", aLambda: ALambda): string {
  const page = (this as unknown as Record<string, unknown>)[which];
  if (page != null && page !== false) {
    return `<li class="page-item ${which}">${aLambda(
      page,
      TopLevel.Pagy!.I18n.translate(`pagy.${which}`),
      {
        classes: "page-link",
        ariaLabel: TopLevel.Pagy!.I18n.translate(`pagy.aria_label.${which}`),
      },
    )}</li>`;
  } else {
    return `<li class="page-item ${which} disabled"><a role="link" class="page-link" aria-disabled="true" aria-label="${TopLevel.Pagy!.I18n.translate(
      `pagy.aria_label.${which}`,
    )}">${TopLevel.Pagy!.I18n.translate(`pagy.${which}`)}</a></li>`;
  }
}
