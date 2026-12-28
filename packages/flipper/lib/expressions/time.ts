import { Date, Time as RubyTime } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCNumeric, rbFSend } from "@blazetrails/ruby-compat/object";
import { RangeError } from "@blazetrails/ruby-compat/range-error";
import { Rational } from "@blazetrails/ruby-compat/rational";
import { checkArity, stringValue } from "@blazetrails/ruby-compat/string/support";

export class Time {
  static readonly UNIX_EPOCH_AJD = new Rational(4_881_175, 2);

  static call(value: unknown): RubyTime | null {
    checkArity(arguments.length, 1, 1);
    try {
      if (rbObjIsKindOf(value, rbCNumeric)) {
        return RubyTime.at(value).utc();
      } else if (typeof value === "string" || value instanceof Uint8Array) {
        value = stringValue(value);
        return RubyTime.parse(value as string).utc();
      } else if (rbObjIsKindOf(value, RubyTime)) {
        return (rbFSend(value, "toTime") as RubyTime).getutc();
      } else if (rbObjIsKindOf(value, Date)) {
        const ajd = rbFSend(value, "ajd") as Rational;
        return RubyTime.at(ajd.minus(this.UNIX_EPOCH_AJD).mul(86_400)).utc();
      }
      return null;
    } catch (e) {
      if (!(
        e instanceof ArgumentError ||
        e instanceof RangeError ||
        e instanceof globalThis.RangeError
      )) {
        throw e;
      }
      return null;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Time, null, "Flipper::Expressions::Time"]]);
