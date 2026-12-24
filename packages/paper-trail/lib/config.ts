import { include } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Singleton } from "@blazetrails/ruby-compat/singleton";
import type { Attribute, Nodes } from "@blazetrails/arel";
import type { PaperTrailOptions } from "./model-config.js";
import { YAML } from "./serializers/yaml.js";

/** @noRailsEquivalent PERMANENT */
export interface Serializer {
  load(string: string | null): unknown;
  dump(object: unknown): string;
  whereObjectCondition(arelField: Attribute, field: string, value: unknown): Nodes.Node;
}

export class Config {
  declare static instance: () => Config;

  associationReifyErrorBehaviour: string | null = null;
  objectChangesAdapter: object | null = null;
  serializer: Serializer;
  versionLimit: number | null = null;
  hasPaperTrailDefaults: PaperTrailOptions;
  versionErrorBehavior: string;

  private _mutex: Mutex;
  private _enabled: boolean;

  constructor() {
    this._mutex = new Mutex();
    this._enabled = true;

    this.serializer = YAML;
    this.hasPaperTrailDefaults = {};
    this.versionErrorBehavior = "legacy";
  }

  get enabled(): boolean {
    return this._mutex.synchronize(() => !!this._enabled) as boolean;
  }

  set enabled(enable: boolean) {
    this._mutex.synchronize(() => {
      this._enabled = enable;
    }) as void;
  }
}

include(Config, Singleton);
