import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pagy } from "../../../pagy.js";
import type { ALambda } from "../support/a-lambda.js";

/** @internal */
export function bulmaHtmlFor(this: Pagy, which: "previous" | "next", aLambda: ALambda): string {
  const page = (this as unknown as Record<string, unknown>)[which];
  return `<li>${
    page != null && page !== false
      ? aLambda(page, TopLevel.Pagy!.I18n.translate(`pagy.${which}`), {
          classes: `pagination-${which}`,
          ariaLabel: TopLevel.Pagy!.I18n.translate(`pagy.aria_label.${which}`),
        })
      : `<a role="link" class="pagination-${which}" disabled aria-disabled="true" aria-label="${TopLevel.Pagy!.I18n.translate(
          `pagy.aria_label.${which}`,
        )}">${TopLevel.Pagy!.I18n.translate(`pagy.${which}`)}</a>`
  }</li>`;
}
