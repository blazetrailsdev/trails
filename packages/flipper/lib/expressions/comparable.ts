import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { checkArity } from "@blazetrails/ruby-compat/string/support";
import { TypeError } from "@blazetrails/ruby-compat/type-error";

export class Comparable {
  static operator(): string {
    throw new NotImplementedError();
  }

  static call(left: unknown, right: unknown): boolean {
    checkArity(arguments.length, 2, 2);
    try {
      return (
        rbObjRespondTo(left, this.operator()) &&
        rbObjRespondTo(right, this.operator()) &&
        (rbFSend(left, this.operator(), right) as boolean)
      );
    } catch (e) {
      if (!(e instanceof ArgumentError || e instanceof TypeError)) throw e;
      return false;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Comparable, null, "Flipper::Expressions::Comparable"]]);
