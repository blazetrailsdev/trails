import { Concern, extend, type Duration } from "@blazetrails/activesupport";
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

  isTimedout(lastAccess: ReturnType<Duration["ago"]> | null): boolean | null {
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
      interface Timeoutable {
        isTimedout(lastAccess: ReturnType<Duration["ago"]> | null): boolean | null;
        get timeoutIn(): Duration | null;
      }

      namespace Timeoutable {
        interface ClassMethods {
          timeoutIn: Duration | null;
        }
      }
    }
  }
}
