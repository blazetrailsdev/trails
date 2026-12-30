import { TopLevel } from "@blazetrails/ruby-compat/object";
import { AdapterBuilder, type AdapterCallable, type WrapperClass } from "./adapter-builder.js";
import type { Adapter } from "./adapter.js";
import { Memory } from "./adapters/memory.js";
import type { DSL } from "./dsl.js";

export class Configuration {
  /** @internal */
  private _builder: AdapterBuilder;
  /** @internal */
  private _default: () => DSL;

  constructor(_options: object = {}) {
    this._builder = new AdapterBuilder((builder) => builder.store(Memory));
    this._default = () => TopLevel.Flipper!.new(this._builder.toAdapter());
  }

  adapter(): Adapter;
  adapter(block: () => Adapter): AdapterCallable;
  adapter(block?: () => Adapter): Adapter | AdapterCallable {
    if (block) {
      const result = this._builder.store(block);
      this.changedBang();
      return result;
    } else {
      return this._builder.toAdapter();
    }
  }

  buildStore(): Adapter {
    return this._builder.buildStore();
  }

  wrap(adapter: Adapter): Adapter {
    return this._builder.wrap(adapter);
  }

  use<A extends unknown[]>(klass: WrapperClass<A>, ...args: A): ((adapter: Adapter) => Adapter)[];
  use<A extends unknown[], B extends (...args: never[]) => unknown>(
    klass: WrapperClass<[...A, B]>,
    ...argsAndBlock: [...args: A, block: B]
  ): ((adapter: Adapter) => Adapter)[];
  use(klass: WrapperClass<unknown[]>, ...args: unknown[]): ((adapter: Adapter) => Adapter)[] {
    const result = this._builder.use(klass, ...args);
    this.changedBang();
    return result;
  }

  default(): DSL;
  default(block: () => DSL): () => DSL;
  default(block?: () => DSL): DSL | (() => DSL) {
    if (block) {
      this._default = block;
      this.changedBang();
      return block;
    } else {
      return this._default();
    }
  }

  /** @internal */
  protected changedBang(): void {}
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "Flipper::Configuration"]]);
