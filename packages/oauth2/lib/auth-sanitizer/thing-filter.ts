import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbRegSUnion } from "@blazetrails/ruby-compat/regexp";

export class ThingFilter {
  readonly things: readonly string[];
  readonly label: string;
  readonly patternSource: string;

  constructor(things: unknown, { label }: { label: unknown }) {
    this.things = Object.freeze(rbFArray(things).map((thing) => rbObjAsString(thing)));
    this.label = rbObjAsString(label);
    this.patternSource = rbRegSUnion(this.things).source;
  }

  isFiltered(thingName: unknown): boolean {
    const thingNameStr = rbObjAsString(thingName);
    return this.things.some((thing) => thingNameStr.includes(thing));
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ThingFilter, null, "OAuth2::AUTH_SANITIZER::ThingFilter"]]);
