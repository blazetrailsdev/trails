import { TopLevel, rbInspect } from "@blazetrails/ruby-compat/object";

import { InternalError } from "../../../classes/exceptions.js";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bulmaSeriesNav(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);

  let html = `<ul class="pagination-list">${this.bulmaHtmlFor("previous", aLambda)}`;
  for (const item of this.series(rest)) {
    if (Number.isInteger(item)) {
      html += `<li>${aLambda(item, this.pageLabel(item), { classes: "pagination-link" })}</li>`;
    } else if (typeof item === "string" && item !== "gap") {
      html += `<li><a role="link" class="pagination-link is-current" aria-current="page" aria-disabled="true">${this.pageLabel(
        item,
      )}</a></li>`;
    } else if (item === "gap") {
      html += `<li><span class="pagination-ellipsis">${TopLevel.Pagy!.I18n.translate("pagy.gap")}</span></li>`;
    } else {
      throw new InternalError(
        `expected item types in series to be Integer, String or :gap; got ${rbInspect(item)}`,
      );
    }
  }
  html += `${this.bulmaHtmlFor("next", aLambda)}</ul>`;

  return this.wrapSeriesNav(html, `pagy-bulma series-nav ${classes}`, rest);
}
