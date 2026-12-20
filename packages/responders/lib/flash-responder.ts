import { dasherize, humanize, isBlank, isPresent, underscore } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Responders } from "./namespaces.js";

interface Flash {
  get(k: string): unknown;
  set(k: string, v: unknown): unknown;
}

interface FlashResponderHost {
  _flash: unknown;
  _notice: unknown;
  _alert: unknown;
  _flashNow: unknown;
  controller: {
    flash: Promise<Flash & { now: Flash }>;
    helpers(): { t(key: string, options: Record<string, unknown>): unknown };
    controllerPath(): string;
    controllerName(): string | null;
    actionName: string;
    flashInterpolationOptions?(): Record<string, unknown>;
  };
  format: string;
  resource: unknown;
  hasErrors(): boolean;
  isGet(): boolean;
  defaultAction(): unknown;
  isSetFlashMessage(): boolean;
  setFlashMessageBang(): Promise<void>;
  setFlash(key: string, value: unknown): Promise<void>;
  isSetFlashNow(): boolean;
  mountI18nOptions(status: string): Record<string, unknown>;
  controllerInterpolationOptions(): Record<string, unknown> | undefined;
  resourceName(): string;
  flashDefaultsByNamespace(status: string): string[];
}

let flashKeys: string[] = ["notice", "alert"];
let namespaceLookup = false;

export const FlashResponder = {
  get flashKeys(): string[] {
    return flashKeys;
  },

  set flashKeys(value: string[]) {
    flashKeys = value;
  },

  get namespaceLookup(): boolean {
    return namespaceLookup;
  },

  set namespaceLookup(value: boolean) {
    namespaceLookup = value;
  },

  async toHtml(this: FlashResponderHost): Promise<unknown> {
    if (this.isSetFlashMessage()) await this.setFlashMessageBang();
    return rbCallSuper(this, FlashResponder.toHtml);
  },

  async toJs(this: FlashResponderHost): Promise<unknown> {
    if (this.isSetFlashMessage()) await this.setFlashMessageBang();
    return rbCallSuper(this, FlashResponder.toJs);
  },

  /** @internal */
  async setFlashMessageBang(this: FlashResponderHost): Promise<void> {
    let status: string;
    if (this.hasErrors()) {
      status = FlashResponder.flashKeys.at(-1)!;
      await this.setFlash(status, this._alert);
    } else {
      status = FlashResponder.flashKeys[0];
      await this.setFlash(status, this._notice);
    }

    if (isPresent((await this.controller.flash).get(status))) return;

    const options = this.mountI18nOptions(status);
    const message = this.controller.helpers().t((options.default as string[]).shift()!, options);
    await this.setFlash(status, message);
  },

  /** @internal */
  async setFlash(this: FlashResponderHost, key: string, value: unknown): Promise<void> {
    if (isBlank(value)) return;
    let flash: Flash = await this.controller.flash;
    if (this.isSetFlashNow()) flash = (flash as Flash & { now: Flash }).now;
    const current = flash.get(key);
    if (current == null || current === false) flash.set(key, value);
  },

  /** @internal */
  isSetFlashNow(this: FlashResponderHost): boolean {
    if (this._flashNow === true || this.format === "js") return true;
    const defaultAction = this.defaultAction();
    if (defaultAction == null || defaultAction === false) return false;
    return this.hasErrors() ? this._flashNow === "onFailure" : this._flashNow === "onSuccess";
  },

  /** @internal */
  isSetFlashMessage(this: FlashResponderHost): boolean {
    return !this.isGet() && this._flash !== false;
  },

  /** @internal */
  mountI18nOptions(this: FlashResponderHost, status: string): Record<string, unknown> {
    const options: Record<string, unknown> = {
      default: this.flashDefaultsByNamespace(status),
      resource_name: this.resourceName(),
      downcase_resource_name: this.resourceName().toLowerCase(),
    };

    const controllerOptions = this.controllerInterpolationOptions();
    if (controllerOptions != null) {
      Object.assign(options, controllerOptions);
    }

    return options;
  },

  /** @internal */
  controllerInterpolationOptions(this: FlashResponderHost): Record<string, unknown> | undefined {
    if (rbObjRespondTo(this.controller, "flashInterpolationOptions"))
      return this.controller.flashInterpolationOptions!();
    return undefined;
  },

  /** @internal */
  resourceName(this: FlashResponderHost): string {
    const klass = (this.resource as object).constructor;
    if (rbObjRespondTo(klass, "modelName")) {
      return (klass as unknown as { modelName: { human(): string } }).modelName.human();
    } else {
      return humanize(underscore(rbModName(klass)!));
    }
  },

  /**
   * @internal
   * @inventedArm underscore — PERMANENT
   * @inventedArm dasherize — PERMANENT
   */
  flashDefaultsByNamespace(this: FlashResponderHost, status: string): string[] {
    const defaults: string[] = [];
    const slices = this.controller.controllerPath().split("/");
    const lookup = FlashResponder.namespaceLookup;
    const actionName = dasherize(underscore(this.controller.actionName));

    do {
      slices[slices.length - 1] = this.controller.controllerName()!;
      const controllerScope = `:flash.${slices.join(".")}.${actionName}.${status}`;

      let actionsScope: string;
      if (lookup) {
        slices[slices.length - 1] = "actions";
        actionsScope = slices.join(".");
      } else {
        actionsScope = "actions";
      }
      actionsScope = `:flash.${actionsScope}.${actionName}.${status}`;

      defaults.push(`${controllerScope}_html`);
      defaults.push(controllerScope);

      defaults.push(`${actionsScope}_html`);
      defaults.push(actionsScope);

      slices.shift();
    } while (slices.length > 0 && lookup);

    defaults.push("");
    return defaults;
  },
};

Object.defineProperties(FlashResponder, {
  flashKeys: { enumerable: false },
  namespaceLookup: { enumerable: false },
});

Responders.FlashResponder = FlashResponder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FlashResponder, null, "Responders::FlashResponder"]]);
