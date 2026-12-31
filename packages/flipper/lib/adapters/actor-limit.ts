import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Adapter, AdapterGate, AdapterThing } from "../adapter.js";
import { Error } from "../errors.js";
import type { Feature } from "../feature.js";
import { Actor } from "../gates/actor.js";
import { Wrapper } from "./wrapper.js";

export class LimitExceeded extends Error {}

export class ActorLimit extends Wrapper {
  static readonly LimitExceeded: typeof LimitExceeded = LimitExceeded;

  readonly limit: number;

  static get syncMode(): unknown {
    return Thread.current().get("flipper_actor_limit_sync_mode");
  }

  static set syncMode(value: unknown) {
    Thread.current().set("flipper_actor_limit_sync_mode", value);
  }

  /** @inventedArm forkLocal — PERMANENT */
  static async withSyncMode<T>(block: () => T | Promise<T>): Promise<T> {
    return await Thread.forkLocal("flipper_actor_limit_sync_mode", async () => {
      const oldValue = this.syncMode;
      try {
        this.syncMode = true;
        return await block();
      } finally {
        this.syncMode = oldValue;
      }
    });
  }

  constructor(adapter: Adapter, limit = 100) {
    super(adapter);
    this.limit = limit;
  }

  override async enable(
    feature: Feature,
    gate: AdapterGate,
    resource: AdapterThing,
  ): Promise<boolean> {
    if (
      gate instanceof Actor &&
      !(this.constructor as typeof ActorLimit).syncMode &&
      (await this.isOverLimit(feature, resource))
    ) {
      throw new LimitExceeded(
        `Actor limit of ${this.limit} exceeded for feature ${feature.key}. See https://www.flippercloud.io/docs/features/actors#limitations`,
      );
    } else {
      return await super.enable(feature, gate, resource);
    }
  }

  /** @internal */
  private async isOverLimit(feature: Feature, resource: AdapterThing): Promise<boolean> {
    const actors = await feature.actorsValue();
    return actors.size >= this.limit && !actors.has(resource.value as string);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ActorLimit, null, "Flipper::Adapters::ActorLimit"],
  [() => LimitExceeded, null, "Flipper::Adapters::ActorLimit::LimitExceeded"],
]);
