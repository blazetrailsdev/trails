import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { rbInspect, toS } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { describe, expectTypeOf, it } from "vitest";

describe("ruby-compat", () => {
  it("answers Ruby's types", () => {
    expectTypeOf(rbInspect({ a: 1 })).toEqualTypeOf<string>();
    expectTypeOf(toS(null)).toEqualTypeOf<string>();
    expectTypeOf(kernelInteger("1")).toEqualTypeOf<number | bigint>();
    expectTypeOf(new ArgumentError("bad")).toExtend<StandardError>();
  });

  it("types a range by its ends", () => {
    const range = new Range(1, 5);
    expectTypeOf(range).toEqualTypeOf<Range<number>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 2..3)
    new Range();
  });
});

describe("Logger#formatter", () => {
  it("types what a callable formatter is given", () => {
    const logger = new Logger(null);
    logger.formatter = {
      call: (severity, _datetime, _progname, msg) => `${severity.toLowerCase()} ${String(msg)}`,
    };
    logger.formatter = (severity) => severity;
    logger.formatter = (_severity, _datetime, _progname, msg: string) => msg;
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'level' for a String
    logger.formatter = { call: (severity) => severity.level };
  });
});
