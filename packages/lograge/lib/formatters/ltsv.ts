import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export class LTSV {
  call(data: Record<string, unknown>): string {
    const fields = this.fieldsToDisplay(data);

    const event = fields.map((key) => this.format(key, data[key]));
    return event.join("\t");
  }

  fieldsToDisplay(data: Record<string, unknown>): string[] {
    return Object.keys(data);
  }

  format(key: string, value: unknown): string {
    if (key === "error") {
      value = `'${this.escape(value)}'`;
    } else if (rbFloatTypeP(value)) {
      value = format("%.2f", value);
    }

    return `${key}:${rbObjAsString(value)}`;
  }

  /** @internal */
  private escape(string: unknown): string {
    let value = typeof string === "string" ? string : rbObjAsString(string);

    value = value.replaceAll("\\", () => "\\\\");
    value = value.replaceAll("\n", "\\n");
    value = value.replaceAll("\r", "\\r");
    value = value.replaceAll("\t", "\\t");

    return value;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LTSV, null, "Lograge::Formatters::LTSV"]]);
