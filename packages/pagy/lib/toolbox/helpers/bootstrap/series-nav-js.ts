import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bootstrapSeriesNavJs(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);
  const tokens = {
    before: `<ul class="${classes}">${this.bootstrapHtmlFor("previous", aLambda)}`,
    anchor: `<li class="page-item">${aLambda(
      TopLevel.Pagy!.PAGE_TOKEN,
      TopLevel.Pagy!.LABEL_TOKEN,
      {
        classes: "page-link",
      },
    )}</li>`,
    current:
      `<li class="page-item active"><a role="link" class="page-link" ` +
      `aria-current="page" aria-disabled="true">${TopLevel.Pagy!.LABEL_TOKEN}</a></li>`,
    gap: `<li class="page-item gap disabled"><a role="link" class="page-link" aria-disabled="true">${TopLevel.Pagy!.I18n.translate(
      "pagy.gap",
    )}</a></li>`,
    after: `${this.bootstrapHtmlFor("next", aLambda)}</ul>`,
  };

  return this.wrapSeriesNavJs(tokens, "pagy-bootstrap series-nav-js", rest);
}
