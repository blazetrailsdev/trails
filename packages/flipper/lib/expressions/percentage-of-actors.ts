import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericMul } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric, rbFSend, rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbStrPlus } from "@blazetrails/ruby-compat/string/method-table";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { Zlib } from "@blazetrails/ruby-compat/zlib";

export class PercentageOfActors {
  static readonly SCALING_FACTOR = 1_000;

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   */
  static call(
    text: unknown,
    percentage: unknown,
    { context = {} }: { context?: { featureName?: unknown } } = {},
  ): boolean {
    // eslint-disable-next-line prefer-rest-params
    const last = arguments[arguments.length > 2 ? 2 : 1] as
      { context?: unknown } | null | undefined;
    const kwargs = arguments.length > 3 || last?.context != null ? 1 : 0;
    checkArity(arguments.length - kwargs, 2, 2);
    if (!rbObjIsKindOf(percentage, rbCNumeric)) return false;

    const prefix = rtest(context.featureName) ? context.featureName : "";
    return rbFSend(
      Zlib.crc32(rbStrPlus(b(rbObjAsString(prefix)), b(rbObjAsString(text)))) %
        (100 * this.SCALING_FACTOR),
      "<",
      numericMul(percentage, this.SCALING_FACTOR),
    ) as boolean;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfActors, null, "Flipper::Expressions::PercentageOfActors"]]);
