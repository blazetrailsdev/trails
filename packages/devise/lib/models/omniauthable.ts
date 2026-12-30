import { Concern, extend, type Included } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";
import "../modules.js";

export interface OmniauthableClass {
  omniauthProviders: string[];
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "omniauthProviders");

export class Omniauthable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }
}

extend(Omniauthable, Concern);
Object.defineProperty(Omniauthable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Omniauthable = Omniauthable;

declare module "../devise.js" {
  namespace Devise {
    namespace Models {
      type Omniauthable = Included<import("./omniauthable.js").Omniauthable>;

      namespace Omniauthable {
        type ClassMethods = OmniauthableClass;
      }
    }
  }
}
