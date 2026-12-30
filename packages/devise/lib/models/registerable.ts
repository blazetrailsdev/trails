import { Concern, extend, type Included } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../modules.js";

export const ClassMethods = {
  newWithSession<T>(this: new (params: unknown) => T, params: unknown, _session: unknown): T {
    return new this(params);
  },
};
Devise.Models!.config(ClassMethods, "signInAfterChangePassword");

export class Registerable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }
}

extend(Registerable, Concern);
Object.defineProperty(Registerable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Registerable = Registerable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      type Registerable = Included<import("./registerable.js").Registerable>;

      namespace Registerable {
        interface ClassMethods {
          signInAfterChangePassword: boolean;
          newWithSession<T>(this: new (params: unknown) => T, params: unknown, session: unknown): T;
        }
      }
    }
  }
}
