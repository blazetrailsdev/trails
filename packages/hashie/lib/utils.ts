import { Complex } from "@blazetrails/ruby-compat/complex";
import { classModule, rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { Method } from "@blazetrails/ruby-compat/method";
import { rbCInteger } from "@blazetrails/ruby-compat/numeric-class";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { isSymbol } from "@blazetrails/ruby-compat/symbol";

export class Utils {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @internal */
  private static _integerClasses: (typeof rbCInteger)[] | null = null;

  static methodInformation(boundMethod: Method): string {
    if (boundMethod.sourceLocation()) {
      return `defined at ${boundMethod.sourceLocation()!.join(":")}`;
    } else {
      return `defined in ${rbObjAsString(boundMethod.owner())}`;
    }
  }

  static safeDup<T>(value: T): T {
    if (
      value instanceof Complex ||
      value === false ||
      value == null ||
      value instanceof Rational ||
      value instanceof Method ||
      isSymbol(value) ||
      value === true ||
      this.integerClasses().some((klass) => rbObjIsKindOf(value, klass))
    ) {
      return value;
    } else {
      return rbObjDup(value);
    }
  }

  static integerClasses(): (typeof rbCInteger)[] {
    return (this._integerClasses ??= [rbCInteger]);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Utils, null, "Hashie::Utils"]]);
