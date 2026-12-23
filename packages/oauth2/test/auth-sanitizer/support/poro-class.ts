import { include } from "@blazetrails/ruby-compat/include";
import { AUTH_SANITIZER as Sanitizer } from "../../../lib/auth-sanitizer.js";
import type { FilteredAttributes } from "../../../lib/auth-sanitizer/filtered-attributes.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Poro extends FilteredAttributes {}
export class Poro {
  declare static filteredAttributes: (...attributes: string[]) => void;
  declare static filteredAttributeNames: () => string[];

  constructor() {
    this._thingFilter = new Sanitizer.ThingFilter(new.target.filteredAttributeNames(), {
      label: Sanitizer.filteredLabel(),
    });
  }
}

export class PoroClass extends Poro {
  constructor(
    readonly secret: string,
    readonly name: string,
  ) {
    super();
  }
}
include(PoroClass, Sanitizer.FilteredAttributes);
PoroClass.filteredAttributes("secret");
