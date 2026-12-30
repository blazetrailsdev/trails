import { ActionController } from "../../namespaces.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { classAttribute, Concern, delegate, extend } from "@blazetrails/activesupport";
import type { helperMethod, HelpersClassMethods } from "../../abstract-controller/helpers.js";
import type { FlashHash } from "../../action-dispatch/middleware/flash.js";
import type { RedirectToOptions, RedirectToResponseOptions } from "./redirecting.js";

export type RedirectToResponseOptionsAndFlash<FlashType extends string = never> =
  RedirectToResponseOptions & {
    alert?: string;
    notice?: string;
    flash?: Record<string, unknown>;
  } & { [K in NoInfer<FlashType>]?: unknown };

/** @internal */
export interface FlashClassHost extends HelpersClassMethods {
  helperMethod?: OmitThisParameter<typeof helperMethod>;
  prototype: object;
  _flashTypes: string[];
  methodAdded(name: string): void;
  addFlashTypes(...types: string[]): void;
}

/** @inventedArm if — PERMANENT */
export function redirectTo<FlashType extends string = never>(
  this: { constructor: unknown; flash: Promise<FlashHash> },
  options: RedirectToOptions = {},
  responseOptionsAndFlash: RedirectToResponseOptionsAndFlash<FlashType> = {},
): number | Promise<number> {
  const assignments: ((flash: FlashHash) => unknown)[] = [];
  for (const flashType of (this.constructor as FlashClassHost)._flashTypes) {
    const type = (responseOptionsAndFlash as Record<string, unknown>)[flashType];
    delete (responseOptionsAndFlash as Record<string, unknown>)[flashType];
    if (type != null && type !== false) {
      assignments.push((flash) => flash.set(flashType, type));
    }
  }

  const otherFlashes = responseOptionsAndFlash.flash;
  delete responseOptionsAndFlash.flash;
  if (otherFlashes != null && (otherFlashes as unknown) !== false) {
    assignments.push((flash) => flash.update(otherFlashes));
  }

  if (assignments.length > 0) {
    return this.flash.then((flash) => {
      for (const assign of assignments) assign(flash);
      return rbCallSuper(this, redirectTo, options, responseOptionsAndFlash) as
        number | Promise<number>;
    });
  }
  return rbCallSuper(this, redirectTo, options, responseOptionsAndFlash) as
    number | Promise<number>;
}

export function addFlashTypes(this: FlashClassHost, ...types: string[]): void {
  for (const type of types) {
    if (this._flashTypes.includes(type)) continue;

    Object.defineProperty(this.prototype, type, {
      async get(this: { request: { flash: Promise<FlashHash> } }) {
        return (await this.request.flash).get(type);
      },
      configurable: true,
    });
    rbClearMethodCache();
    this.methodAdded(type);
    if (typeof this.helperMethod === "function") this.helperMethod(type);

    this._flashTypes = [...this._flashTypes, type];
  }
}

export const ClassMethods = { addFlashTypes };

export const Flash = { ClassMethods, redirectTo };
extend(Flash, Concern);
Concern.included.call(Flash, null, function (this: FlashClassHost) {
  classAttribute.call(this, "_flashTypes", { instanceAccessor: false, default: [] });

  delegate.call(this.prototype, "flash", { to: "request" });
  this.addFlashTypes("alert", "notice");
});

ActionController.Flash = Flash;
