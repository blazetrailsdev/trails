import { TopLevel } from "@blazetrails/ruby-compat/object";
import { OptionError } from "../../classes/exceptions.js";
import type { NumericHelpers, Options, Pagy } from "../../pagy.js";

export function limitTagJs(this: Pagy & NumericHelpers, options: Options = {}): string {
  const {
    id = null,
    itemName = null,
    clientLimit = this._options.clientLimit,
  } = options as {
    id?: string | false | null;
    itemName?: string | false | null;
    clientLimit?: unknown;
  };
  if (clientLimit == null || clientLimit === false) {
    throw new OptionError(this, "clientLimit", "to be truthy", clientLimit);
  }

  const limitInput =
    `<input name="limit" type="number" min="1" max="${clientLimit as number}" value="${this._limit}" ` +
    `style="padding: 0; text-align: center; width: ${String(this._limit).length + 1}rem;">${TopLevel.Pagy!.A_TAG}`;
  const urlToken = this.composePageUrl(TopLevel.Pagy!.PAGE_TOKEN, {
    limit: TopLevel.Pagy!.LIMIT_TOKEN as never,
  });

  return `<span${id != null && id !== false ? ` id="${id}"` : ""} class="pagy limit-tag-js" ${this.dataPagyAttribute(
    "ltj",
    this._from,
    urlToken,
    TopLevel.Pagy!.PAGE_TOKEN,
    TopLevel.Pagy!.LIMIT_TOKEN,
  )}><label>${TopLevel.Pagy!.I18n.translate("pagy.limit_tag_js", {
    item_name:
      itemName != null && itemName !== false
        ? itemName
        : TopLevel.Pagy!.I18n.translate("pagy.item_name", { count: this._limit }),
    limit_input: limitInput,
    count: this._limit,
  })}</label></span>`;
}
