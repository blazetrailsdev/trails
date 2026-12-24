import { Hash } from "@blazetrails/ruby-compat/hash";

export class CustomCache {
  private _store = new Hash<unknown, unknown>();

  toH(): Hash<unknown, unknown> {
    return this._store;
  }

  get(key: unknown): unknown {
    return this._store.get(key);
  }

  set(key: unknown, value: unknown): unknown {
    this._store.set(key, value);
    return value;
  }
}
