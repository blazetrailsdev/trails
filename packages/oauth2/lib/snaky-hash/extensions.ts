import { TopLevel } from "@blazetrails/ruby-compat/object";

type Block = { call(value: unknown): unknown }["call"];

export class Extensions {
  /** @internal */
  _extensions!: Map<string, Block>;

  constructor() {
    this.reset();
  }

  reset(): Map<string, Block> {
    this._extensions = new Map();
    return this._extensions;
  }

  add(name: string, block: Block): Block {
    if (this.isHas(name)) {
      throw new TopLevel.SnakyHash!.Error(`Extension already defined named '${name}'`);
    }

    this._extensions.set(name, block);
    return block;
  }

  isHas(name: string): boolean {
    return this._extensions.has(name);
  }

  run(value: unknown): unknown {
    for (const block of this._extensions.values()) {
      value = block(value);
    }
    return value;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Extensions, null, "SnakyHash::Extensions"]]);
