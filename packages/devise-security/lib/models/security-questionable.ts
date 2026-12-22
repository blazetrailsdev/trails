import { Concern, extend } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule } from "@blazetrails/ruby-compat/include";
import "../devise-security.js";

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    SecurityQuestionable?: typeof SecurityQuestionable;
  }
}

export class SecurityQuestionable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
}

extend(SecurityQuestionable, Concern);

Devise.Models!.SecurityQuestionable = SecurityQuestionable;
