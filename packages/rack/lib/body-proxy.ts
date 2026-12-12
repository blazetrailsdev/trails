import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Rack } from "./namespaces.js";

export class BodyProxy {
  protected body: any;
  private block: () => unknown;
  private _closed = false;
  /** @noRailsEquivalent PERMANENT */
  private _closing: void | Promise<void> = undefined;

  constructor(body: any, block: () => unknown) {
    this.body = body;
    this.block = block;
  }

  close(): void | Promise<void> {
    if (this._closed) return this._closing;
    this._closed = true;
    let closed: unknown;
    try {
      if (rbObjRespondTo(this.body, "close")) {
        closed = this.body.close();
      }
    } finally {
      if (!(closed instanceof Promise)) this._closing = this.block() as void | Promise<void>;
    }
    if (closed instanceof Promise) {
      this._closing = closed.finally(() => this.block() as Promise<void>);
    }
    return this._closing;
  }

  get closed(): boolean {
    return this._closed;
  }

  /** @noRailsEquivalent PERMANENT */
  async *[Symbol.asyncIterator](): AsyncIterator<any> {
    if (this.body && typeof this.body[Symbol.asyncIterator] === "function") {
      for await (const item of this.body) yield item;
    } else if (Array.isArray(this.body)) {
      for (const item of this.body) yield item;
    } else if (this.body && typeof this.body[Symbol.iterator] === "function") {
      for (const item of this.body) yield item;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  *[Symbol.iterator](): Iterator<any> {
    const items: any[] = [];
    this.each((item) => items.push(item));
    yield* items;
  }

  /** @noRailsEquivalent PERMANENT */
  each(callback: (item: any) => void): void {
    if (Array.isArray(this.body)) {
      for (const item of this.body) callback(item);
    } else if (this.body && typeof this.body.each === "function") {
      this.body.each(callback);
    } else if (this.body && typeof this.body[Symbol.iterator] === "function") {
      for (const item of this.body) callback(item);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  toArray(): any[] {
    try {
      if (Array.isArray(this.body)) return this.body;
      if (typeof this.body.toArray === "function") return this.body.toArray();
      const result: any[] = [];
      this.each((item) => result.push(item));
      return result;
    } finally {
      this._closing = this.close();
    }
  }

  respondToMissing(methodName: string, _includeAll = false): boolean {
    switch (methodName) {
      case "toStr":
        return false;
      default:
        return rbObjRespondTo(this.body, methodName);
    }
  }

  methodMissing(methodName: string, ...args: unknown[]): any {
    switch (methodName) {
      case "toStr":
        throw new NoMethodError(
          `undefined method 'to_str' for an instance of Rack::BodyProxy`,
          "to_str",
          args,
          false,
          { receiver: this },
        );
      case "toAry":
        try {
          return rbFSend(this.body, methodName, ...args);
        } finally {
          this._closing = this.close();
        }
      default:
        return rbFSend(this.body, methodName, ...args);
    }
  }
}

Rack.BodyProxy = BodyProxy;

Object.setPrototypeOf(
  BodyProxy.prototype,
  new Proxy(Object.create(Object.getPrototypeOf(BodyProxy.prototype) as object) as object, {
    get: (target, prop, receiver: BodyProxy) => {
      if (
        Reflect.has(target, prop) ||
        typeof prop !== "string" ||
        receiver === BodyProxy.prototype ||
        !receiver.respondToMissing(prop)
      ) {
        return Reflect.get(target, prop, receiver);
      }
      return (...args: unknown[]) => receiver.methodMissing(prop, ...args);
    },
  }),
);
