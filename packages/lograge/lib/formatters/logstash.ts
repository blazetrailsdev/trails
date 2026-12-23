import { constDefined, include, type Included } from "@blazetrails/ruby-compat/include";
import { puts } from "@blazetrails/ruby-compat/io";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { TopLevel, rbObjAsString } from "@blazetrails/ruby-compat/object";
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

  loadDependencies(): void {
    try {
      if (!constDefined(TopLevel, "LogStash")) {
        throw new LoadError("cannot load such file -- logstash-event");
      }
      reopenTime();
    } catch (error) {
      if (!(error instanceof LoadError)) throw error;
      puts.call(stdout, "You need to install the logstash-event gem to use the logstash output.");
      throw error;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Logstash, null, "Lograge::Formatters::Logstash"]]);
