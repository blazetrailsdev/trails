import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Options, Pagy } from "../../../pagy.js";

/** @internal */
export function wrapInputNavJs(
  this: Pagy,
  html: string,
  navClasses: string,
  options: Options = {},
): string {
  const {
    id = null,
    ariaLabel = null,
    ...rest
  } = options as Options & {
    id?: string | false | null;
    ariaLabel?: string | false | null;
  };
  return `<nav${id != null && id !== false ? ` id="${id}"` : ""} class="${navClasses}" ${this.navAriaLabelAttribute({ ariaLabel })} ${(() => {
    const data: unknown[] = [
      "inj",
      this.composePageUrl(TopLevel.Pagy!.PAGE_TOKEN, rest),
      TopLevel.Pagy!.PAGE_TOKEN,
    ];
    if (this.isKeynav()) data.push(this._update);
    return this.dataPagyAttribute(...data);
  })()}>${html}</nav>`;
}
