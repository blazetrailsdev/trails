/* eslint-disable blazetrails/ruby-compat-native-required -- the remainder of a Float or a BigDecimal is an object, which Array#include? compares by `==` */
import { aryIncludes } from "@blazetrails/ruby-compat/array";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericFloor, numericModulo } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric } from "@blazetrails/ruby-compat/numeric-class";
import { Range } from "@blazetrails/ruby-compat/range";
import { rbEqq, rbEqual } from "@blazetrails/ruby-compat/rb-equal";

export class Arabic {
  static readonly FROM_3_TO_10: readonly number[] = Object.freeze(new Range(3, 10).toA());
  static readonly FROM_11_TO_99: readonly number[] = Object.freeze(new Range(11, 99).toA());

  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const mod100 = numericModulo(n, 100);

      if (rbEqual(n, 0)) {
        return ":zero";
      } else if (rbEqual(n, 1)) {
        return ":one";
      } else if (rbEqual(n, 2)) {
        return ":two";
      } else if (aryIncludes(Arabic.FROM_3_TO_10, mod100)) {
        return ":few";
      } else if (aryIncludes(Arabic.FROM_11_TO_99, mod100)) {
        return ":many";
      } else {
        return ":other";
      }
    };
  }
}

export class ScottishGaelic {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const floorn = numericFloor(n);

      if (rbEqual(floorn, 1) || rbEqual(floorn, 11)) {
        return ":one";
      } else if (rbEqual(floorn, 2) || rbEqual(floorn, 12)) {
        return ":two";
      } else if (new Range(3, 19).isInclude(floorn as number)) {
        return ":few";
      } else {
        return ":other";
      }
    };
  }
}

export class UpperSorbian {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const mod100 = numericModulo(n, 100);

      switch (true) {
        case rbEqq(1, mod100):
          return ":one";
        case rbEqq(2, mod100):
          return ":two";
        case rbEqq(3, mod100):
        case rbEqq(4, mod100):
          return ":few";
        default:
          return ":other";
      }
    };
  }
}

export class Icelandic {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (
        rbObjIsKindOf(n, rbCNumeric) &&
        rbEqual(numericModulo(n, 10), 1) &&
        !rbEqual(numericModulo(n, 100), 11)
      ) {
        return ":one";
      } else {
        return ":other";
      }
    };
  }
}

export class Lithuanian {
  static readonly FROM_2_TO_9: readonly number[] = Object.freeze(new Range(2, 9).toA());
  static readonly FROM_11_TO_19: readonly number[] = Object.freeze(new Range(11, 19).toA());

  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const mod10 = numericModulo(n, 10);
      const mod100 = numericModulo(n, 100);

      if (rbEqual(mod10, 1) && !aryIncludes(Lithuanian.FROM_11_TO_19, mod100)) {
        return ":one";
      } else if (
        aryIncludes(Lithuanian.FROM_2_TO_9, mod10) &&
        !aryIncludes(Lithuanian.FROM_11_TO_19, mod100)
      ) {
        return ":few";
      } else {
        return ":other";
      }
    };
  }
}

export class Latvian {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (
        rbObjIsKindOf(n, rbCNumeric) &&
        rbEqual(numericModulo(n, 10), 1) &&
        !rbEqual(numericModulo(n, 100), 11)
      ) {
        return ":one";
      } else {
        return ":other";
      }
    };
  }
}

export class Macedonian {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (
        rbObjIsKindOf(n, rbCNumeric) &&
        rbEqual(numericModulo(n, 10), 1) &&
        !rbEqual(numericModulo(n, 100), 11)
      ) {
        return ":one";
      } else {
        return ":other";
      }
    };
  }
}

export class Polish {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      const mod10 = numericModulo(n, 10);
      const mod100 = numericModulo(n, 100);

      if (rbEqual(n, 1)) {
        return ":one";
      } else if (aryIncludes([2, 3, 4], mod10) && !aryIncludes([12, 13, 14], mod100)) {
        return ":few";
      } else if (aryIncludes([0, 1, 5, 6, 7, 8, 9], mod10) || aryIncludes([12, 13, 14], mod100)) {
        return ":many";
      } else {
        return ":other";
      }
    };
  }
}

export class Slovenian {
  static rule(): (n: unknown) => string {
    return (n) => {
      if (!rbObjIsKindOf(n, rbCNumeric)) return ":other";

      switch (true) {
        case rbEqq(1, numericModulo(n, 100)):
          return ":one";
        case rbEqq(2, numericModulo(n, 100)):
          return ":two";
        case rbEqq(3, numericModulo(n, 100)):
        case rbEqq(4, numericModulo(n, 100)):
          return ":few";
        default:
          return ":other";
      }
    };
  }
}

export class Welsh {
  static rule(): (n: unknown) => string {
    return (n) => {
      switch (true) {
        case rbEqq(0, n):
          return ":zero";
        case rbEqq(1, n):
          return ":one";
        case rbEqq(2, n):
          return ":two";
        case rbEqq(3, n):
          return ":few";
        case rbEqq(6, n):
          return ":many";
        default:
          return ":other";
      }
    };
  }
}
