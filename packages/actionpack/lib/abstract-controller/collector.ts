import { camelize, underscore } from "@blazetrails/activesupport";
import { included, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { KERNEL_METHODS, PROTOCOL_PROBES } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Mime, MimeType } from "../action-dispatch/http/mime-type.js";

const spliced = new WeakSet<object>();

type MimeMethod = (
  this: { custom(mime: MimeType | undefined, ...args: unknown[]): unknown },
  ...args: unknown[]
) => unknown;

export const Collector = { methodMissing } as {
  [name: string]: MimeMethod | typeof methodMissing;
  methodMissing: typeof methodMissing;
} & { generateMethodForMime: typeof generateMethodForMime };

Object.defineProperty(Collector, "generateMethodForMime", {
  value: generateMethodForMime,
  enumerable: false,
});

Object.defineProperty(Collector, included, {
  enumerable: false,
  value: (base: { prototype: object }): void => {
    const link = base.prototype;
    if (spliced.has(link)) return;
    spliced.add(link);
    Object.setPrototypeOf(
      link,
      new Proxy(Object.create(Object.getPrototypeOf(link) as object) as object, {
        get(target, prop, receiver: { methodMissing: typeof methodMissing }) {
          const value = Reflect.get(target, prop, receiver);
          if (value !== undefined || typeof prop === "symbol" || Reflect.has(target, prop)) {
            return value;
          }
          if (KERNEL_METHODS.has(prop) || PROTOCOL_PROBES.has(prop)) return value;
          const symbol = underscore(prop);
          const defined = Reflect.get(target, symbol, receiver);
          if (typeof defined === "function") return defined;
          return (...args: unknown[]) => receiver.methodMissing(symbol, ...args);
        },
      }),
    );
  },
});

function generateMethodForMime(mime: MimeType | string): void {
  const sym = typeof mime === "string" ? mime : mime.toSym()!;
  const method: MimeMethod = function (this, ...args) {
    return this.custom(Mime.get(sym), ...args);
  };
  Collector[camelize(symbolToS(sym), "lower")] = method;
}

MimeType.SET.each((mime) => {
  generateMethodForMime(mime);
});

MimeType.registerCallback((mime) => {
  if (!Object.hasOwn(Collector, camelize(symbolToS(mime.toSym()!), "lower"))) {
    generateMethodForMime(mime);
  }
});

/**
 * @internal
 * @inventedArm if — PERMANENT
 * @inventedArm throw — PERMANENT
 */
export function methodMissing(this: object, symbol: string, ...args: unknown[]): unknown {
  const mimeConstant = Mime.get(symbol);
  if (mimeConstant == null) {
    throw new NoMethodError(
      "To respond to a custom format, register it as a MIME type first: " +
        "https://guides.rubyonrails.org/action_controller_advanced_topics.html#restful-downloads. " +
        "If you meant to respond to a variant like :tablet or :phone, not a custom format, " +
        "be sure to nest your variant response within a format response: " +
        "format.html { |html| html.tablet { ... } }",
    );
  }

  if (MimeType.SET.isInclude(mimeConstant)) {
    Collector.generateMethodForMime(mimeConstant);
    const name = camelize(symbol, "lower");
    if (!(name in this)) {
      throw new NoMethodError(
        `undefined method '${symbol}' for an instance of ${rbObjClassname(this)}`,
        symbol,
        args,
        false,
        { receiver: this },
      );
    }
    return rbFSend(this, name, ...args);
  } else {
    return rbCallSuper(this, methodMissing, symbol, ...args);
  }
}
