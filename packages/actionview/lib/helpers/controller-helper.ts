import { attrInternal, delegate, InheritableOptions } from "@blazetrails/activesupport";
import { basicObjRespondTo, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

export interface ControllerHelperHost {
  /** @internal */
  _controller: ControllerLike | null;
  /** @internal */
  _request: unknown;
  /** @internal */
  _config: unknown;
  /** @internal */
  _defaultFormBuilder: unknown;
}

export interface ControllerLike {
  request?: unknown;
  performCaching?: boolean;
  instrumentFragmentCache?<T>(name: string, key: unknown, block: () => T): T;
  config?(): { inheritableCopy(): unknown };
  defaultFormBuilder?(): unknown;
  logger?: unknown;
}

export const CONTROLLER_DELEGATES = [
  "requestForgeryProtectionToken",
  "params",
  "session",
  "cookies",
  "response",
  "headers",
  "flash",
  "actionName",
  "controllerName",
  "controllerPath",
] as const;

export function assignController(
  this: ControllerHelperHost,
  controller: ControllerLike | null,
): void {
  this._controller = controller;
  if (controller) {
    if (rbObjRespondTo(controller, "request")) this._request = controller.request;
    if (rbObjRespondTo(controller, "config")) {
      this._config = controller.config!().inheritableCopy();
    } else {
      this._config = new InheritableOptions();
    }
    if (rbObjRespondTo(controller, "defaultFormBuilder"))
      this._defaultFormBuilder = controller.defaultFormBuilder!();
  } else {
    this._request ??= null;
    this._config = new InheritableOptions();
    this._defaultFormBuilder ??= null;
  }
}

export function logger(this: ControllerHelperHost): unknown {
  const controller = this._controller;
  return controller && rbObjRespondTo(controller, "logger") ? controller.logger : undefined;
}

export function isRespondTo(
  this: ControllerHelperHost,
  methodName: string,
  _includePrivate: boolean = false,
): boolean {
  if ((CONTROLLER_DELEGATES as readonly string[]).includes(methodName))
    return rbObjRespondTo(this._controller, methodName);
  return basicObjRespondTo(this, methodName);
}

/** @noRailsEquivalent PERMANENT */
export type ControllerDelegate = (typeof CONTROLLER_DELEGATES)[number];

/** @noRailsEquivalent PERMANENT */
export interface ViewAssigns {} // eslint-disable-line @typescript-eslint/no-empty-object-type

export class ControllerHelper {}

attrInternal.call(ControllerHelper.prototype, "controller", "request");

delegate.call(ControllerHelper.prototype, ...CONTROLLER_DELEGATES, { to: "controller" });

Object.assign(ControllerHelper.prototype, { assignController, logger, isRespondTo });
