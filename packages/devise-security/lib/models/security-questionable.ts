import { Concern, extend, type Included } from "@blazetrails/activesupport";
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

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      type SecurityQuestionable = Included<
        import("@blazetrails/devise-security").SecurityQuestionable
      >;
    }
  }
}
