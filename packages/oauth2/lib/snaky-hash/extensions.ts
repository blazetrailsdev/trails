import { TopLevel } from "@blazetrails/ruby-compat/object";

type Block = (value: never) => unknown;

export class Extensions {
  private extensions!: Map<string, Block>;

  constructor() {
    this.reset();
  }

  reset(): Map<string, Block> {
    this.extensions = new Map();
    return this.extensions;
  }

  add(name: string, block: Block): Block {
    if (this.isHas(name)) {
      throw new TopLevel.SnakyHash!.Error(`Extension already defined named '${name}'`);
    }

    this.extensions.set(name, block);
    return block;
  }

  isHas(name: string): boolean {
    return this.extensions.has(name);
  }

  run(value: unknown): unknown {
    for (const block of this.extensions.values()) {
      value = block(value as never);
    }
    return value;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Extensions, null, "SnakyHash::Extensions"]]);
