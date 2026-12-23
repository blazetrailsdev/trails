import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { KeyValue } from "./key-value.js";

export class KeyValueDeep extends KeyValue {
  override call(data: Record<string, unknown>): string {
    return super.call(this.flattenKeys(data) as Record<string, unknown>);
  }

  protected flattenKeys(data: unknown, prefix = ""): unknown {
    if (isPlainHash(data) || Array.isArray(data)) return this.flattenObject(data, prefix);

    return data;
  }

  protected flattenObject(data: object, prefix: string): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    this.loopOnObject(data, (key, value) => {
      if (prefix !== "") key = `${prefix}_${key}`;
      if (isPlainHash(value) || Array.isArray(value)) {
        Object.assign(result, this.flattenKeys(value, String(key)));
      } else {
        result[key] = value;
      }
    });
    return result;
  }

  protected loopOnObject(
    data: object,
    block: (key: string | number, value: unknown) => void,
  ): void {
    if (Array.isArray(data)) {
      data.forEach((value, index) => {
        block(index, value);
      });
      return;
    }
    for (const [key, value] of Object.entries(data)) block(key, value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => KeyValueDeep, null, "Lograge::Formatters::KeyValueDeep"]]);
