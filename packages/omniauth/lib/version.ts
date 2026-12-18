import { classModule } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export class OmniAuth {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly VERSION = "2.4.2";
}

TopLevel.OmniAuth = OmniAuth;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    OmniAuth?: typeof OmniAuth;
  }
}
