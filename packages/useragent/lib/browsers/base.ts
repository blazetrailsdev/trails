import { Browsers as BrowsersSeat } from "../namespaces.js";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { basicObjRespondTo, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Comparable } from "../comparable.js";
import type { UserAgent } from "../user-agent.js";
import { Version } from "../version.js";

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type -- Ruby `include` / `delegate` (`browsers/base.rb:4`); the class/interface merge is how the mixin surfaces on the type side. */
export interface Base extends Included<typeof Comparable> {}

export interface BaseHash {
  browser: string | null;
  platform: string | null;
  os: string | null;
  mobile: boolean;
  bot: boolean;
  version: (number | string)[] | null;
  comment: string[] | null;
}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging -- see the interface above. */
export class Base extends Array<UserAgent> {
  /** @noRailsEquivalent PERMANENT */
  static get [Symbol.species](): ArrayConstructor {
    return Array;
  }

  constructor(array: readonly UserAgent[] = []) {
    super();
    this.push(...array);
  }

  compareTo(other: unknown): number | false | null {
    if (
      rbObjRespondTo(this, "browser") &&
      rbObjRespondTo(other, "browser") &&
      this.browser() === (other as Base).browser()
    ) {
      return this.version()!.compareTo(new Version((other as Base).version()));
    } else {
      return false;
    }
  }

  eql(other: unknown): boolean {
    return this.equals(other);
  }

  override toString(): string {
    return this.toStr();
  }

  /** @noRailsEquivalent PERMANENT */
  toStr(): string {
    return this.join(" ");
  }

  application(): UserAgent | null {
    return this[0] ?? null;
  }

  browser(): string | null {
    const application = this.application();
    return application && application.product;
  }

  version(): Version | null {
    const application = this.application();
    return application && application.version;
  }

  platform(): string | null {
    return null;
  }

  os(): string | null {
    return null;
  }

  isRespondTo(symbol: string, _includeAll = false): boolean {
    return this.detectProduct(symbol) ? true : basicObjRespondTo(this, symbol);
  }

  methodMissing(method: string, ..._args: unknown[]): UserAgent {
    const product = this.detectProduct(method);
    if (product) return product;
    throw new NoMethodError(
      `undefined method '${method}' for an instance of ${rbObjClassname(this)}`,
      method,
    );
  }

  isMobile(): boolean {
    const application = this.application();
    const os = this.os();
    if (this.detectProduct("Mobile") || this.detectComment("Mobile")) {
      return true;
    } else if (os != null && /Android/.test(os)) {
      return true;
    } else if (application && application.detectComment((c) => /^IEMobile/m.test(c))) {
      return true;
    } else {
      return false;
    }
  }

  isBot(): boolean {
    const application = this.application();
    let product: string;
    if (application == null) {
      return true;
    } else if (this.detectCommentMatch(/bot/i)) {
      return true;
    } else if (this.detectProduct("Chrome-Lighthouse")) {
      return true;
    } else if ((product = application.product)) {
      return product.includes("bot");
    } else {
      return false;
    }
  }

  toH(): BaseHash | null {
    const application = this.application();
    if (!application) return null;

    const hash = {
      browser: this.browser(),
      platform: this.platform(),
      os: this.os(),
      mobile: this.isMobile(),
      bot: this.isBot(),
    } as BaseHash;

    const version = this.version();
    if (version) {
      hash.version = version.toA();
    } else {
      hash.version = null;
    }

    const comment = application.comment;
    if (comment) {
      hash.comment = [...comment];
    } else {
      hash.comment = null;
    }

    return hash;
  }

  /** @internal */
  protected detectProduct(product: string): UserAgent | null {
    return (
      this.find((useragent) => String(useragent.product).toLowerCase() === product.toLowerCase()) ??
      null
    );
  }

  /** @internal */
  protected detectComment(comment: string): UserAgent | null {
    return this.find((useragent) => useragent.detectComment((c) => c === comment)) ?? null;
  }

  /** @internal */
  protected detectCommentMatch(regexp: RegExp): RegExpMatchArray | null {
    let commentMatch: RegExpMatchArray | null = null;
    this.find((useragent) => useragent.detectComment((c) => (commentMatch = c.match(regexp))));
    return commentMatch;
  }
}

include(Base, Comparable);

Object.setPrototypeOf(
  Base.prototype,
  new Proxy(Object.create(Array.prototype) as object, {
    get(target, prop: string | symbol, receiver: Base) {
      if (
        typeof prop === "symbol" ||
        PROTOCOL_PROBES.has(prop) ||
        Reflect.has(target, prop) ||
        receiver === Base.prototype
      ) {
        return Reflect.get(target, prop, receiver);
      }
      if (receiver.isRespondTo(prop)) return receiver.methodMissing(prop);
      return undefined;
    },
  }),
);

BrowsersSeat.Base = Base;
