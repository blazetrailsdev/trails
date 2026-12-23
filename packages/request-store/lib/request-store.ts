import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { hashAref, hashAset, hashDelete } from "@blazetrails/ruby-compat/hash";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { VERSION } from "./version.js";

type Store = Record<string, unknown>;

export const RequestStore = {
  name: "RequestStore",
  /** @noRailsEquivalent PERMANENT */
  VERSION,

  get store(): Store {
    const store = Thread.current().get("request_store") as Store | null;
    return store ?? (Thread.current().set("request_store", {}) as Store);
  },

  set store(store: Store) {
    Thread.current().set("request_store", store);
  },

  clearBang(): void {
    Thread.current().set("request_store", {});
  },

  beginBang(): void {
    Thread.current().set("request_store_active", true);
  },

  endBang(): void {
    Thread.current().set("request_store_active", false);
  },

  isActive(): boolean {
    return (Thread.current().get("request_store_active") as boolean | null) ?? false;
  },

  read(key: string): unknown {
    return hashAref(RequestStore.store, key);
  },

  /** @noRailsEquivalent PERMANENT */
  get(key: string): unknown {
    return hashAref(RequestStore.store, key);
  },

  write<T>(key: string, value: T): T {
    return hashAset(RequestStore.store, key, value);
  },

  /** @noRailsEquivalent PERMANENT */
  set<T>(key: string, value: T): T {
    return hashAset(RequestStore.store, key, value);
  },

  isExist(key: string): boolean {
    return Object.hasOwn(RequestStore.store, key);
  },

  fetch<T>(key: string, block: () => T): T {
    if (!RequestStore.isExist(key)) hashAset(RequestStore.store, key, block());
    return hashAref(RequestStore.store, key) as T;
  },

  delete(key: string, block?: (key: string) => unknown): unknown {
    return hashDelete(RequestStore.store, key, block);
  },
};

constSet(TopLevel, "RequestStore", RequestStore);
