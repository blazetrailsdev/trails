import { ArgumentError, DateTime } from "@blazetrails/date";
import type { Encoding } from "@blazetrails/ruby-compat/encoding";
import { binaryString } from "@blazetrails/ruby-compat/io";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { DateTimeElement } from "../elements/date-time-element.js";
import { Utilities } from "../utilities.js";
import { NamedStructuredField } from "./named-structured-field.js";
import { Mail } from "../mail.js";

export class CommonDateField extends NamedStructuredField {
  static override isSingular(): boolean {
    return true;
  }

  /** @inventedArm binaryString — PERMANENT */
  static normalizeDatetime(string: unknown): unknown {
    let datetime: ReturnType<typeof DateTime.parse> | undefined;
    if (Utilities.isBlank(string)) {
      datetime = DateTime.now();
    } else {
      const str = rbObjAsString(string) as string | Uint8Array;
      const stripped = (str instanceof Uint8Array ? binaryString(str) : str)
        .replace(/\(.*?\)/g, "")
        .replace(/ +/g, " ");
      try {
        datetime = DateTime.parse(stripped);
      } catch (e) {
        if (!(e instanceof ArgumentError)) throw e;
        if ("invalid date" !== e.message) throw e;
      }
    }

    if (datetime != null) {
      return datetime.strftime("%a, %d %b %Y %H:%M:%S %z");
    } else {
      return string;
    }
  }

  constructor(value: unknown = null, charset: string | Encoding | null = null) {
    super(new.target.normalizeDatetime(value), charset);
  }

  dateTime(): ReturnType<typeof DateTime.parse> | null {
    try {
      const element = this.element();
      return DateTime.parse(`${element.dateString} ${element.timeString}`);
    } catch (e) {
      if (e instanceof ArgumentError && e.message === "invalid date") return null;
      throw e;
    }
  }

  override default(): unknown {
    return this.dateTime();
  }

  override element(): DateTimeElement {
    return (this._element ??= new DateTimeElement(this.value as string)) as DateTimeElement;
  }

  /** @internal */
  doEncode(): string {
    return `${this.name}: ${this.value}\r\n`;
  }

  /** @internal */
  doDecode(): unknown {
    return rbObjAsString(this.value);
  }
}
Mail.CommonDateField = CommonDateField;
