import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { numericMul } from "@blazetrails/ruby-compat/numeric";
import { rbCNumeric, rbFSend, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { checkArity, stringValue } from "@blazetrails/ruby-compat/string/support";
import { Zlib } from "@blazetrails/ruby-compat/zlib";

export class PercentageOfActors {
  static readonly SCALING_FACTOR = 1_000;

  static call(
    text: unknown,
    percentage: unknown,
    { context = {} }: { context?: { featureName?: unknown } } = {},
  ): boolean {
    const kwargs =
      arguments.length > 2 || (percentage as { context?: unknown } | null)?.context != null ? 1 : 0;
    checkArity(arguments.length - kwargs, 2, 2);
    if (!rbObjIsKindOf(percentage, rbCNumeric)) return false;

    const prefix = context.featureName || "";
    return rbFSend(
      Zlib.crc32(`${rbObjAsString(prefix)}${stringValue(rbObjAsString(text))}`) %
        (100 * this.SCALING_FACTOR),
      "<",
      numericMul(percentage, this.SCALING_FACTOR),
    ) as boolean;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfActors, null, "Flipper::Expressions::PercentageOfActors"]]);
