import { Hash } from "@blazetrails/ruby-compat/hash";

export interface PolicyHash {
  get(record: unknown): unknown;
  set(record: unknown, policy: unknown): unknown;
}

export class LegacyStore {
  /** @internal */
  private _store: PolicyHash;

  constructor(hash: PolicyHash = new Hash<unknown, unknown>()) {
    this._store = hash;
  }

  fetch<T>({ user, record }: { user: unknown; record: unknown }, block: () => T): T {
    void user;
    const stored = this._store.get(record);
    if (stored != null && stored !== false) return stored as T;
    const policy = block();
    this._store.set(record, policy);
    return policy;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LegacyStore, null, "Pundit::CacheStore::LegacyStore"]]);
