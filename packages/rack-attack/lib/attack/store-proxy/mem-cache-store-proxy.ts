import { inherited } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "../base-proxy.js";

type ActiveSupportNamespace = {
  Cache?: { MemCacheStore?: abstract new (...args: never) => unknown };
};

export class MemCacheStoreProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  static override async isHandle(store: unknown): Promise<boolean> {
    const Dalli = await import("memjs").catch((error: { code?: string }) => {
      if (error.code === "ERR_MODULE_NOT_FOUND") return null;
      throw error;
    });
    const MemCacheStore = (TopLevel as { ActiveSupport?: ActiveSupportNamespace }).ActiveSupport
      ?.Cache?.MemCacheStore;
    return Dalli != null && MemCacheStore != null && store instanceof MemCacheStore;
  }

  read(name: string, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("read", name, Object.assign(options, { raw: true }));
  }

  write(name: string, value: unknown, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("write", name, value, Object.assign(options, { raw: true }));
  }
}
