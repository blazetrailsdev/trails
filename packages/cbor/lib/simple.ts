import { Struct } from "@blazetrails/ruby-compat/struct";
import { CBOR } from "./namespaces.js";

export class Simple extends Struct.new("value") {
  declare value: number;

  constructor(value: number) {
    super(value);
  }
}

CBOR.Simple = Simple;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Simple, null, "CBOR::Simple"]]);
