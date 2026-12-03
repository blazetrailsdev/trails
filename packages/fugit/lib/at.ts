import { classModule } from "@blazetrails/ruby-compat/include";
import { rbSetClassPathString } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { EtOrbi, type EoTime } from "@blazetrails/et-orbi";
import { Fugit } from "./namespaces.js";

export class At {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static parse(s: unknown): EoTime | null {
    try {
      return EtOrbi.makeTime(s);
    } catch (e) {
      if (e instanceof StandardError || e instanceof TypeError) return null;
      throw e;
    }
  }

  static doParse(s: unknown): EoTime {
    return EtOrbi.makeTime(s);
  }
}

Fugit.At = At;
rbSetClassPathString(At, Fugit, "At");
