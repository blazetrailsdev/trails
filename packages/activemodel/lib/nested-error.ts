import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { Error as ActiveModelError } from "./error.js";
import { ActiveModel } from "./namespaces.js";

export class NestedError extends ActiveModelError {
  readonly innerError: ActiveModelError;

  constructor(
    base: object | null,
    innerError: ActiveModelError,
    overrideOptions: { attribute?: string; type?: string } = {},
  ) {
    super(base, innerError.attribute);
    this.base = base;
    this.innerError = innerError;
    this.attribute = fetch(
      overrideOptions,
      "attribute",
      block(() => innerError.attribute),
    );
    this.type = fetch(
      overrideOptions,
      "type",
      block(() => innerError.type),
    );
    this.rawType = innerError.rawType;
    this.options = innerError.options;
  }

  override get message(): string | null {
    return this.innerError.message;
  }
}

ActiveModel.NestedError = NestedError;
