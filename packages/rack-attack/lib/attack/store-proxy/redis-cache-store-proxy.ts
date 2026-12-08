import { inherited } from "@blazetrails/ruby-compat/include";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";

import { BaseProxy } from "../base-proxy.js";

type ActiveSupportNamespace = { VERSION?: { MAJOR: number } };

export class RedisCacheStoreProxy extends BaseProxy {
  static {
    BaseProxy[inherited](this);
  }

  static override async isHandle(store: unknown): Promise<boolean> {
    return (
      rbModName((store as object | null | undefined)?.constructor ?? Object) ===
      "ActiveSupport::Cache::RedisCacheStore"
    );
  }

  async increment(
    name: string,
    amount: number = 1,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    const ActiveSupport = (TopLevel as { ActiveSupport?: ActiveSupportNamespace }).ActiveSupport;
    if (ActiveSupport?.VERSION != null && ActiveSupport.VERSION.MAJOR < 6) {
      const current = options.expiresIn != null ? await this.read(name) : true;
      if (options.expiresIn != null && (current == null || current === false)) {
        await this.write(name, amount, options);

        return amount;
      }
    }
    return await super.methodMissing("increment", name, amount, options);
  }

  read(name: string, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("read", name, Object.assign(options, { raw: true }));
  }

  write(name: string, value: unknown, options: Record<string, unknown> = {}): unknown {
    return super.methodMissing("write", name, value, Object.assign(options, { raw: true }));
  }

  deleteMatched(matcher: RegExp, options: Record<string, unknown> | null = null): unknown {
    return super.methodMissing("deleteMatched", matcher.source, options);
  }
}
