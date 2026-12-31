import { rbObjClass } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Set } from "@blazetrails/ruby-compat/set";
import { Typecast } from "./typecast.js";

interface AdapterValues {
  boolean?: unknown;
  actors?: Iterable<string> | null;
  groups?: Iterable<string> | null;
  expression?: unknown;
  percentage_of_actors?: unknown;
  percentage_of_time?: unknown;
}

export class GateValues {
  readonly boolean: boolean;
  readonly actors: Set<string>;
  readonly groups: Set<string>;
  readonly expression: unknown;
  readonly percentageOfActors: number | bigint;
  readonly percentageOfTime: number | bigint;

  constructor(adapterValues: AdapterValues) {
    this.boolean = Typecast.toBoolean(adapterValues.boolean);
    this.actors = Typecast.toSet(adapterValues.actors);
    this.groups = Typecast.toSet(adapterValues.groups);
    this.expression = adapterValues.expression ?? null;
    this.percentageOfActors = Typecast.toNumber(adapterValues.percentage_of_actors);
    this.percentageOfTime = Typecast.toNumber(adapterValues.percentage_of_time);
  }

  eql(other: unknown): boolean {
    return (
      rbObjClass(this) === rbObjClass(other) &&
      this.boolean === (other as GateValues).boolean &&
      rbEqual(this.actors, (other as GateValues).actors) &&
      rbEqual(this.groups, (other as GateValues).groups) &&
      rbEqual(this.expression, (other as GateValues).expression) &&
      rbEqual(this.percentageOfActors, (other as GateValues).percentageOfActors) &&
      rbEqual(this.percentageOfTime, (other as GateValues).percentageOfTime)
    );
  }
  declare equals: GateValues["eql"];
}

GateValues.prototype.equals = GateValues.prototype.eql;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GateValues, null, "Flipper::GateValues"]]);
