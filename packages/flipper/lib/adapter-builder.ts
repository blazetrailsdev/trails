import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Adapter } from "./adapter.js";
import { Memory } from "./adapters/memory.js";

export type AdapterClass<A extends unknown[] = never[]> = new (...args: A) => Adapter;
export type WrapperClass<A extends unknown[] = never[]> = new (
  adapter: Adapter,
  ...args: A
) => Adapter;

export type AdapterCallable = (() => Adapter) | { call(): Adapter };

export class AdapterBuilder {
  /** @internal */
  private _stack: ((adapter: Adapter) => Adapter)[];
  /** @internal */
  private _store!: AdapterCallable;

  constructor(block?: (this: AdapterBuilder, builder: AdapterBuilder) => unknown) {
    this._stack = [];

    this.store(Memory);

    if (block) {
      if (block.length === 0) (block as (this: AdapterBuilder) => unknown).call(this);
      else block.call(this, this);
    }
  }

  use<A extends unknown[]>(klass: WrapperClass<A>, ...args: A): ((adapter: Adapter) => Adapter)[];
  use<A extends unknown[], B extends (...args: never[]) => unknown>(
    klass: WrapperClass<[...A, B]>,
    ...argsAndBlock: [...args: A, block: B]
  ): ((adapter: Adapter) => Adapter)[];
  use(klass: WrapperClass<unknown[]>, ...args: unknown[]): ((adapter: Adapter) => Adapter)[] {
    this._stack.push((adapter) => new klass(adapter, ...args));
    return this._stack;
  }

  store(adapter: AdapterCallable): AdapterCallable;
  store<A extends unknown[]>(adapter: AdapterClass<A>, ...args: A): AdapterCallable;
  store(adapter: AdapterCallable | AdapterClass, ...args: unknown[]): AdapterCallable {
    return (this._store = rbObjRespondTo(adapter, "call")
      ? (adapter as AdapterCallable)
      : () => new (adapter as AdapterClass<unknown[]>)(...args));
  }

  toAdapter(): Adapter {
    return this.wrap(this.buildStore());
  }

  buildStore(): Adapter {
    return (this._store as { call(): Adapter }).call();
  }

  wrap(adapter: Adapter): Adapter {
    return this._stack.reduceRight((wrapped, wrapper) => wrapper(wrapped), adapter);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => AdapterBuilder, null, "Flipper::AdapterBuilder"]]);
