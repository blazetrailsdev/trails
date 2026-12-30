import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashAref, hasKey, keys } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Adapter, GatesHash } from "../../adapter.js";
import { Feature, type Instrumenter } from "../../feature.js";
import { GateValues } from "../../gate-values.js";
import { Noop } from "../../instrumenters/noop.js";
import { ActorLimit } from "../actor-limit.js";
import { Strict } from "../strict.js";
import { FeatureSynchronizer } from "./feature-synchronizer.js";

export interface SynchronizerOptions {
  instrumenter?: Instrumenter;
  raise?: boolean;
  cacheBust?: boolean;
  keepNewer?: boolean;
}

export class Synchronizer {
  /** @internal */
  private _local: Adapter;
  /** @internal */
  private _remote: Adapter;
  /** @internal */
  private _instrumenter: Instrumenter;
  /** @internal */
  private _raise: boolean;
  /** @internal */
  private _cacheBust: boolean;
  /** @internal */
  private _keepNewer: boolean;

  constructor(local: Adapter, remote: Adapter, options: SynchronizerOptions = {}) {
    this._local = local;
    this._remote = remote;
    this._instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
    this._raise = Object.hasOwn(options, "raise") ? options.raise! : true;
    this._cacheBust = Object.hasOwn(options, "cacheBust") ? options.cacheBust! : false;
    this._keepNewer = Object.hasOwn(options, "keepNewer") ? options.keepNewer! : true;
  }

  async call(): Promise<null> {
    return (await this._instrumenter.instrument("synchronizer_call.flipper", {}, () =>
      Strict.withSyncMode(() => ActorLimit.withSyncMode(() => this.sync())),
    )) as null;
  }

  /** @internal */
  private async sync(): Promise<null> {
    try {
      const remoteGetAll = await this._remote.getAll({ cacheBust: this._cacheBust });

      const remoteVersion = await this._remote.syncVersion();
      const localVersion = remoteVersion ? await this._local.syncVersion() : null;
      const older = remoteVersion?.isOlderThan(localVersion);
      if (older && this._keepNewer) {
        await this._instrumenter.instrument(
          "synchronizer_stale.flipper",
          { local_version: localVersion, remote_version: remoteVersion },
          () => null,
        );
        return null;
      }

      if (remoteVersion && !rbEqual(remoteVersion, localVersion) && !older) {
        await this._local.setSyncVersion(remoteVersion);
      }

      const localGetAll = await this._local.getAll();

      for (const [featureKey, remoteGatesHash] of remoteGetAll instanceof Map
        ? remoteGetAll
        : Object.entries(remoteGetAll)) {
        const feature = new Feature(featureKey, this._local, { instrumenter: this._instrumenter });
        const localGatesHash = hasKey(localGetAll, featureKey)
          ? (hashAref(localGetAll, featureKey) as GatesHash)
          : this._local.defaultConfig();
        const localGateValues = new GateValues(localGatesHash);
        const remoteGateValues = new GateValues(remoteGatesHash);
        await new FeatureSynchronizer(feature, localGateValues, remoteGateValues).call();
      }

      const localKeys = keys(localGetAll);
      const remoteKeys = keys(remoteGetAll);
      const featuresToAdd = remoteKeys.filter((key) => !localKeys.includes(key));
      for (const key of featuresToAdd) {
        await new Feature(key, this._local, { instrumenter: this._instrumenter }).add();
      }

      const featuresToRemove = localKeys.filter((key) => !remoteKeys.includes(key));
      for (const key of featuresToRemove) {
        await new Feature(key, this._local, { instrumenter: this._instrumenter }).remove();
      }

      return null;
    } catch (exception) {
      if (exception instanceof Exception && !(exception instanceof StandardError)) throw exception;
      await this._instrumenter.instrument(
        "synchronizer_exception.flipper",
        { exception },
        () => null,
      );
      if (this._raise) throw exception;
      return null;
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Synchronizer, null, "Flipper::Adapters::Sync::Synchronizer"]]);
