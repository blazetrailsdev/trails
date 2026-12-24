import { LegacyStore } from "./cache-store/legacy-store.js";
import { NullStore } from "./cache-store/null-store.js";

export interface CacheStoreInterface {
  fetch<T>(key: { user: unknown; record: unknown }, block: () => T): T;
}

export const CacheStore = { name: "CacheStore", LegacyStore, NullStore };

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CacheStore, null, "Pundit::CacheStore"]]);
