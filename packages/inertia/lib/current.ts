import type { Request } from "@blazetrails/actionpack";
import { CurrentAttributes } from "@blazetrails/activesupport";

export class Current extends CurrentAttributes {
  /** @noRailsEquivalent PERMANENT */
  declare static request: Request | null | undefined;
  /** @noRailsEquivalent PERMANENT */
  declare static precognitionCalled: boolean | null | undefined;

  static {
    this.attribute("request", "precognitionCalled");
  }
}
