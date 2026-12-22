import { classModule } from "@blazetrails/ruby-compat/include";
import "./devise-invitable.js";
import { DeviseInvitable } from "./namespaces.js";

export class ParameterSanitizer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
}

DeviseInvitable.ParameterSanitizer = ParameterSanitizer;
