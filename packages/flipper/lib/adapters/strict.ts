import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Adapter, AdapterFeature, GatesHash } from "../adapter.js";
import { Error } from "../errors.js";
import { Wrapper } from "./wrapper.js";

export class NotFound extends Error {
  constructor(name: string) {
    super(
      `Could not find feature ${rbInspect(name)}. Call \`Flipper.add(${rbInspect(name)})\` to create it.`,
    );
  }
}

type StrictHandler = ((feature: AdapterFeature) => unknown) | string | boolean | null;

export class Strict extends Wrapper {
  static readonly NotFound: typeof NotFound = NotFound;

  readonly handler: StrictHandler;

  static get syncMode(): unknown {
    return Thread.current().get("flipper_strict_sync_mode");
  }

  static set syncMode(value: unknown) {
    Thread.current().set("flipper_strict_sync_mode", value);
  }

  /** @inventedArm forkLocal — PERMANENT */
  static async withSyncMode<T>(block: () => T | Promise<T>): Promise<T> {
    return await Thread.forkLocal("flipper_strict_sync_mode", async () => {
      const oldValue = this.syncMode;
      try {
        this.syncMode = true;
        return await block();
      } finally {
        this.syncMode = oldValue;
      }
    });
  }

  /** @inventedArm forkLocal — PERMANENT */
  static async adding<T>(key: string, block: () => T | Promise<T>): Promise<T> {
    return await Thread.forkLocal("flipper_strict_adding", async () => {
      const oldValue = Thread.current().get("flipper_strict_adding");
      try {
        Thread.current().set("flipper_strict_adding", key);
        return await block();
      } finally {
        Thread.current().set("flipper_strict_adding", oldValue);
      }
    });
  }

  static isAdding(key: string): boolean {
    return Thread.current().get("flipper_strict_adding") === key;
  }

  constructor(
    adapter: Adapter,
    handler: StrictHandler = null,
    block?: (feature: AdapterFeature) => unknown,
  ) {
    super(adapter);
    this.handler = block ?? handler;
  }

  override async add(feature: AdapterFeature): Promise<boolean> {
    if (!(this.constructor as typeof Strict).isAdding(feature.key)) {
      await this.assertFeatureExists(feature);
    }
    return await super.add(feature);
  }

  override async get(feature: AdapterFeature): Promise<GatesHash> {
    await this.assertFeatureExists(feature);
    return await super.get(feature);
  }

  override async getMulti(features: readonly AdapterFeature[]): Promise<Record<string, GatesHash>> {
    for (const feature of features) await this.assertFeatureExists(feature);
    return await super.getMulti(features);
  }

  /** @internal */
  private async assertFeatureExists(feature: AdapterFeature): Promise<void> {
    if ((this.constructor as typeof Strict).syncMode) return;
    if ((await this.adapter.features()).has(feature.key)) return;

    const handler = this.handler;
    if (typeof handler === "function") {
      await handler(feature);
    } else if (handler === "warn") {
      warn(new NotFound(feature.key).message);
    } else if (handler === "noop" || handler === false || handler == null) {
      return;
    } else {
      throw new NotFound(feature.key);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Strict, null, "Flipper::Adapters::Strict"],
  [() => NotFound, null, "Flipper::Adapters::Strict::NotFound"],
]);
