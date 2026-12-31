import { Struct } from "@blazetrails/ruby-compat/struct";
import { delegateToPack, isPacker } from "./core-ext.js";
import { CBOR } from "./namespaces.js";
import type { Packer } from "./packer.js";

export class Simple extends Struct.new("value") {
  declare value: number;

  constructor(value: number) {
    super(value);
  }

  toCbor(packer: Packer): Packer;
  toCbor(io?: unknown): Uint8Array | null;
  toCbor(io: unknown = null): Uint8Array | Packer | null {
    if (!isPacker(io)) return delegateToPack(this, io);
    io.writeSimpleValue(this);
    return io;
  }
}

CBOR.Simple = Simple;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Simple, null, "CBOR::Simple"]]);
