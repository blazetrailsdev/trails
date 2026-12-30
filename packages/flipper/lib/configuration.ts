import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { rbFRequireFile } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { AdapterBuilder, type AdapterCallable, type WrapperClass } from "./adapter-builder.js";
import type { Adapter } from "./adapter.js";
import { Memory } from "./adapters/memory.js";
import type { DSL } from "./dsl.js";
import { StatsdSubscriber, type StatsdClient } from "./instrumentation/statsd-subscriber.js";
import type { NamedConfiguration } from "./named-configuration.js";

export class Configuration {
  /** @internal */
  private _builder: AdapterBuilder;
  /** @internal */
  protected _default: () => DSL;
  /** @internal */
  private _namedConfigurations: Map<string, NamedConfiguration>;

  constructor(_options: object = {}) {
    this._builder = new AdapterBuilder((builder) => builder.store(Memory));
    this._default = () => TopLevel.Flipper!.new(this._builder.toAdapter());
    this._namedConfigurations = new Map();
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

  named(name: string): NamedConfiguration;
  named(
    name: string,
    block: (named: NamedConfiguration) => Promise<unknown>,
  ): Promise<NamedConfiguration>;
  named(name: string, block: (named: NamedConfiguration) => unknown): NamedConfiguration;
  named(
    name: string,
    block?: (named: NamedConfiguration) => unknown,
  ): NamedConfiguration | Promise<NamedConfiguration> {
    name = TopLevel.Flipper!.normalizeNamedInstanceName(name);
    TopLevel.Flipper!.validateNamedInstanceNameBang(name);

    const existing = this.namedConfiguration(name);
    if (existing) {
      const result = block?.(existing);
      /** @inventedArm if — PERMANENT */
      if (result instanceof Promise) return result.then(() => existing);
      return existing;
    }

    const created = new TopLevel.Flipper!.NamedConfiguration(name);
    const publish = (): NamedConfiguration | Promise<NamedConfiguration> => {
      const published = this._namedConfigurations.putIfAbsent(name, created) ?? created;
      if (block && published !== created) {
        const result = block(published);
        /** @inventedArm if — PERMANENT */
        if (result instanceof Promise) return result.then(() => published);
      }
      return published;
    };
    const result = block?.(created);
    /** @inventedArm if — PERMANENT */
    if (result instanceof Promise) return result.then(publish);
    return publish();
  }

  namedConfiguration(name: string): NamedConfiguration | null {
    const found = this._namedConfigurations.get(name);
    if (found) return found;

    return (
      this._namedConfigurations.get(TopLevel.Flipper!.normalizeNamedInstanceName(name)) ?? null
    );
  }

  namedInstanceNames(): string[] {
    return this._namedConfigurations.keys();
  }

  namedConfigurations(): NamedConfiguration[] {
    return this._namedConfigurations.values();
  }

  get statsd(): StatsdClient | null {
    return StatsdSubscriber.client;
  }

  async setStatsd(client: StatsdClient | null): Promise<void> {
    await rbFRequireFile(
      decodeURIComponent(new URL("instrumentation/statsd", import.meta.url).pathname),
    );
    StatsdSubscriber.client = client;
  }

  /** @internal */
  protected changedBang(): void {}
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Configuration, null, "Flipper::Configuration"]]);
