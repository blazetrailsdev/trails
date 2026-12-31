import { Struct } from "@blazetrails/ruby-compat/struct";
import { delegateToPack, isPacker } from "./core-ext.js";
import { CBOR } from "./namespaces.js";
import type { Packer } from "./packer.js";

export class Tagged<T = unknown> extends Struct.new("tag", "value") {
  declare tag: number | bigint;
  declare value: T;

  constructor(tag: number | bigint, value: T) {
    super(tag, value);
  }

  toCbor(packer: Packer): Packer;
  toCbor(io?: unknown): Uint8Array | null;
  toCbor(io: unknown = null): Uint8Array | Packer | null {
    if (!isPacker(io)) return delegateToPack(this, io);
    io.writeTaggedValue(this);
    return io;
  }
}

CBOR.Tagged = Tagged;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Tagged, null, "CBOR::Tagged"]]);
