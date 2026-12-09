import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bulmaSeriesNavJs(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);
  const tokens = {
    before: `<ul class="pagination-list">${this.bulmaHtmlFor("previous", aLambda)}`,
    anchor: `<li>${aLambda(TopLevel.Pagy!.PAGE_TOKEN, TopLevel.Pagy!.LABEL_TOKEN, { classes: "pagination-link" })}</li>`,
    current:
      `<li><a role="link" class="pagination-link is-current" ` +
      `aria-current="page" aria-disabled="true">${TopLevel.Pagy!.LABEL_TOKEN}</a></li>`,
    gap: `<li><span class="pagination-ellipsis">${TopLevel.Pagy!.I18n.translate("pagy.gap")}</span></li>`,
    after: `${this.bulmaHtmlFor("next", aLambda)}</ul>`,
  };

  return this.wrapSeriesNavJs(tokens, `pagy-bulma series-nav-js ${classes}`, rest);
}
