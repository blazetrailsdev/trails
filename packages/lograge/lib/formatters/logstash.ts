import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Event, reopenTime } from "../logstash-event/event.js";
import { MethodAndPath } from "./helpers/method-and-path.js";

export class Logstash {
  declare methodAndPathString: Included<typeof MethodAndPath>["methodAndPathString"];

  static {
    include(this, MethodAndPath);
  }

  call(data: Record<string, unknown>): string {
    this.loadDependencies();
    const event = new Event(data);

    event.set(
      "message",
      `[${rbObjAsString(data.status)}]${this.methodAndPathString(data)}(${rbObjAsString(data.controller)}#${rbObjAsString(data.action)})`,
    );
    return event.toJSON();
  }

  /**
   * @missingRailsCall require — PERMANENT
   * @missingRailsCall puts — PERMANENT
   */
  loadDependencies(): void {
    reopenTime();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Logstash, null, "Lograge::Formatters::Logstash"]]);
