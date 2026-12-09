import { inherited } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "../base-proxy.js";
import { DalliProxy } from "./dalli-proxy.js";

type ActiveSupportNamespace = {
  Cache?: { MemCacheStore?: abstract new (...args: never) => unknown };
};

export class MemCacheStoreProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  static override isHandle(store: unknown): boolean {
    const Dalli = DalliProxy._Dalli;
    const MemCacheStore = (TopLevel as { ActiveSupport?: ActiveSupportNamespace }).ActiveSupport
      ?.Cache?.MemCacheStore;
    return Dalli !== undefined && MemCacheStore != null && store instanceof MemCacheStore;
  }

  read(name: string, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("read", name, Object.assign(options, { raw: true }));
  }

  write(name: string, value: unknown, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("write", name, value, Object.assign(options, { raw: true }));
  }
}
