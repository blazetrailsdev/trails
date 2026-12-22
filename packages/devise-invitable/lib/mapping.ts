import { classModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import "./devise-invitable.js";
import { DeviseInvitable } from "./namespaces.js";

type Options = Record<string, unknown> & { controllers?: Record<string, string> };

export class Mapping {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  defaultControllers(options: Options): void {
    if (!rtest(options.module)) {
      options.controllers ??= {};
      options.controllers.registrations ??= "devise_invitable/registrations";
    }
    rbCallSuper(this, Mapping.prototype.defaultControllers, options);
  }
}

DeviseInvitable.Mapping = Mapping;
