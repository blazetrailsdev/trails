import { Struct } from "@blazetrails/ruby-compat/struct";
import { CBOR } from "./namespaces.js";

export class Tagged<T = unknown> extends Struct.new("tag", "value") {
  declare tag: number | bigint;
  declare value: T;

  constructor(tag: number | bigint, value: T) {
    super(tag, value);
  }
}

CBOR.Tagged = Tagged;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Tagged, null, "CBOR::Tagged"]]);
