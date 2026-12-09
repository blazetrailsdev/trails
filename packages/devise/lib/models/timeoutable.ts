import { Concern, extend, type Duration } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import { Devise } from "../namespaces.js";

interface Comparable {
  compare(other: unknown): number | null;
}

export const ClassMethods = {};
Devise.Models!.config(ClassMethods, "timeoutIn");

export class Timeoutable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  static requiredFields(_klass: unknown): string[] {
    return [];
  }

  isTimedout(lastAccess: Comparable | null): unknown {
    return this.timeoutIn != null && lastAccess && lastAccess.compare(this.timeoutIn.ago())! <= 0;
  }

  get timeoutIn(): Duration | null {
    return (this.constructor as unknown as { timeoutIn: Duration | null }).timeoutIn;
  }
}

extend(Timeoutable, Concern);
Object.defineProperty(Timeoutable, "ClassMethods", { value: ClassMethods });

Devise.Models!.Timeoutable = Timeoutable;
