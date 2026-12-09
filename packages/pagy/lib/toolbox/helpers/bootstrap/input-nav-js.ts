import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { NumericHelpers, Options, Pagy } from "../../../pagy.js";

/** @internal */
export function bootstrapInputNavJs(this: Pagy & NumericHelpers, options: Options = {}): string {
  const { classes = "pagination", ...rest } = options as Options & { classes?: string };
  const aLambda = this.aLambda(rest);

  const input =
    `<input name="page" type="number" min="1" max="${(this as unknown as { last: number }).last}" value="${this._page}" aria-current="page" ` +
    `style="text-align: center; width: ${String(this._page).length + 1}rem; padding: 0; border-radius: .25rem; ` +
    `border: none; display: inline-block;" class="page-link active">${TopLevel.Pagy!.A_TAG}`;

  const html = `<ul class="${classes}">${this.bootstrapHtmlFor(
    "previous",
    aLambda,
  )}<li class="page-item"><label class="page-link">${TopLevel.Pagy!.I18n.translate(
    "pagy.input_nav_js",
    {
      page_input: input,
      pages: this._last,
    },
  )}</label></li>${this.bootstrapHtmlFor("next", aLambda)}</ul>`;

  return this.wrapInputNavJs(html, "pagy-bootstrap input-nav-js", rest);
}
