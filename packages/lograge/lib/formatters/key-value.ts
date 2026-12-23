import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";

export class KeyValue {
  call(data: Record<string, unknown>): string {
    return this.fieldsToDisplay(data)
      .map((key) => this.format(key, data[key]))
      .join(" ");
  }

  protected fieldsToDisplay(data: Record<string, unknown>): string[] {
    return Object.keys(data);
  }

  protected format(key: string, value: unknown): string {
    return `${key}=${rbObjAsString(this.parseValue(key, value))}`;
  }

  protected parseValue(key: string, value: unknown): unknown {
    if (key === "error") return `'${rbObjAsString(value)}'`;
    if (rbFloatTypeP(value)) return format("%.2f", value);

    return value;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => KeyValue, null, "Lograge::Formatters::KeyValue"]]);
