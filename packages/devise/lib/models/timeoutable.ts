import { Concern, extend, type Duration, type Included } from "@blazetrails/activesupport";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../modules.js";
import "../hooks/timeoutable.js";

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "timeoutIn");

export class Timeoutable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }

  isTimedout(lastAccess: unknown): unknown {
    return this.timeoutIn != null && lastAccess && cmp(lastAccess, this.timeoutIn.ago())! <= 0;
  }

  get timeoutIn(): Duration | null {
    return (this.constructor as unknown as { timeoutIn: Duration | null }).timeoutIn;
  }
}

extend(Timeoutable, Concern);
Object.defineProperty(Timeoutable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Timeoutable = Timeoutable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      interface Timeoutable
        extends
          Included<import("./timeoutable.js").Timeoutable>,
          Pick<import("./timeoutable.js").Timeoutable, "timeoutIn"> {}

      namespace Timeoutable {
        interface ClassMethods {
          timeoutIn: Duration | null;
        }
      }
    }
  }
}
