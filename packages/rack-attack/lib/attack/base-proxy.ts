import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { inherited } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";

export class BaseProxy extends SimpleDelegator {
  /** @internal */
  private static _proxies?: (typeof BaseProxy)[];

  static proxies(): (typeof BaseProxy)[] {
    return (BaseProxy._proxies ??= []);
  }

  /** @noRailsEquivalent PERMANENT */
  static [inherited](klass: typeof BaseProxy): void {
    this.proxies().push(klass);
  }

  static async lookup(store: unknown): Promise<typeof BaseProxy | null> {
    for (const proxy of this.proxies()) {
      if (await proxy.isHandle(store)) return proxy;
    }
    return null;
  }

  static isHandle(_store: unknown): boolean | Promise<boolean> {
    throw new NotImplementedError();
  }
}
