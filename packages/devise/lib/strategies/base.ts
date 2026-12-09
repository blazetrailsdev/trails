import { rtest } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StrategiesBase } from "@blazetrails/warden";
import type { Mapping } from "../mapping.js";
import { Devise } from "../namespaces.js";
import type { CookieJar } from "../trails/warden-compat.js";
import "../trails/warden-compat.js";

export class Base extends StrategiesBase {
  /** @internal */
  private _mapping?: Mapping;

  /** @noRailsEquivalent PERMANENT */
  declare cookies: () => CookieJar;

  override isStore(): boolean {
    return !rtest(this.env["devise.skip_storage"]);
  }

  mapping(): Mapping {
    return (this._mapping ??= (() => {
      const mapping = Devise.mappings[this.scope!];
      if (mapping == null) throw new RuntimeError(`Could not find mapping for ${this.scope}`);
      return mapping;
    })());
  }
}

Devise.Strategies.Base = Base;
