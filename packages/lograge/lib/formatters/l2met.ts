import { rbFloatTypeP } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { trTrans } from "@blazetrails/ruby-compat/string/tr";
import { KeyValue } from "./key-value.js";

export class L2met extends KeyValue {
  static readonly L2MET_FIELDS: readonly string[] = Object.freeze([
    "method",
    "path",
    "format",
    "source",
    "status",
    "error",
    "duration",
    "view",
    "db",
    "location",
  ]);

  static readonly UNWANTED_FIELDS: readonly string[] = Object.freeze(["controller", "action"]);

  override call(data: Record<string, unknown>): string {
    return super.call(this.modifyPayload(data));
  }

  protected override fieldsToDisplay(data: Record<string, unknown>): string[] {
    return [...L2met.L2MET_FIELDS, ...this.additionalFields(data)];
  }

  protected additionalFields(data: Record<string, unknown>): string[] {
    return Object.keys(data)
      .filter((key) => !L2met.L2MET_FIELDS.includes(key))
      .filter((key) => !L2met.UNWANTED_FIELDS.includes(key));
  }

  protected override format(key: string, value: unknown): string {
    if (rbFloatTypeP(value)) key = `measure#page.${key}`;

    return super.format(key, value);
  }

  protected modifyPayload(data: Record<string, unknown>): Record<string, unknown> {
    if (data.controller != null && data.action != null) data.source = this.sourceField(data);

    return data;
  }

  protected sourceField(data: Record<string, unknown>): string {
    return `${trTrans(rbObjAsString(data.controller), "/", "-", false)}:${rbObjAsString(data.action)}`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => L2met, null, "Lograge::Formatters::L2met"]]);
