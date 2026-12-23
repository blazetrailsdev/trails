import { transformKeys } from "@blazetrails/activesupport";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { MethodAndPath } from "./helpers/method-and-path.js";

export class Graylog2 {
  declare methodAndPathString: Included<typeof MethodAndPath>["methodAndPathString"];

  static {
    include(this, MethodAndPath);
  }

  call(data: Record<string, unknown>): Record<string, unknown> {
    return {
      ...transformKeys(data, (k) => this.underscorePrefix(k)),
      short_message: this.shortMessage(data),
    };
  }

  underscorePrefix(key: string): string {
    return `_${key}`;
  }

  shortMessage(data: Record<string, unknown>): string {
    return `[${rbObjAsString(data.status)}]${this.methodAndPathString(data)}(${rbObjAsString(data.controller)}#${rbObjAsString(data.action)})`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Graylog2, null, "Lograge::Formatters::Graylog2"]]);
