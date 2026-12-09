import { TopLevel, rbInspect } from "@blazetrails/ruby-compat/object";

import { InternalError } from "../../../classes/exceptions.js";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bootstrapSeriesNav(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);

  let html = `<ul class="${classes}">${this.bootstrapHtmlFor("previous", aLambda)}`;
  for (const item of this.series(rest)) {
    if (Number.isInteger(item)) {
      html += `<li class="page-item">${aLambda(item, { classes: "page-link" })}</li>`;
    } else if (typeof item === "string" && item !== "gap") {
      html += `<li class="page-item active"><a role="link" class="page-link" aria-current="page" aria-disabled="true">${this.pageLabel(
        item,
      )}</a></li>`;
    } else if (item === "gap") {
      html += `<li class="page-item gap disabled"><a role="link" class="page-link" aria-disabled="true">${TopLevel.Pagy!.I18n.translate(
        "pagy.gap",
      )}</a></li>`;
    } else {
      throw new InternalError(
        `expected item types in series to be Integer, String or :gap; got ${rbInspect(item)}`,
      );
    }
  }
  html += `${this.bootstrapHtmlFor("next", aLambda)}</ul>`;

  return this.wrapSeriesNav(html, "pagy-bootstrap series-nav", rest);
}
