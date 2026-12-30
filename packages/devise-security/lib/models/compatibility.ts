import { Concern, extend } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { ActiveRecordPatch, NotPersistedError } from "./compatibility/active-record-patch.js";

declare module "@blazetrails/devise/namespaces" {
  interface DeviseModels {
    Compatibility?: typeof Compatibility;
  }
}

export class Compatibility {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static NotPersistedError = NotPersistedError;
  static ActiveRecordPatch = ActiveRecordPatch;
}

extend(Compatibility, Concern);
include(Compatibility, ActiveRecordPatch);

Devise.Models!.Compatibility = Compatibility;

declare module "@blazetrails/devise/devise" {
  namespace Devise {
    namespace Models {
      interface Compatibility {
        updateAttributeWithoutValidatonsOrCallbacks(name: string, value: unknown): Promise<boolean>;
      }
    }
  }
}
