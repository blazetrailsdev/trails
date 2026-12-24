export class NullStore {
  static #instance = new NullStore();

  static get instance(): NullStore {
    return NullStore.#instance;
  }

  fetch<T>(_key: { user: unknown; record: unknown }, block: () => T): T {
    return block();
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => NullStore, null, "Pundit::CacheStore::NullStore"]]);
