import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { ActionController } from "../../namespaces.js";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Concern, Notifications, Rescuable, extend, include } from "@blazetrails/activesupport";

/** @internal */
export function handlerForRescue(
  this: object,
  exception: unknown,
  ...rest: unknown[]
): ((e: unknown) => unknown) | null {
  const handler = rbCallSuper(this, handlerForRescue, exception, ...rest) as
    | ((e: unknown) => unknown)
    | null;
  if (handler != null) {
    Notifications.instrument("rescue_from_callback.action_controller", { exception: exception });
    return handler;
  }
  return null;
}

export const ClassMethods = { handlerForRescue };

export const Rescue = { ClassMethods, isShowDetailedExceptions, processAction };
extend(Rescue, Concern);
include(Rescue, Rescuable);

interface RescueHost {
  request: { env: Record<string, unknown> };
  isShowDetailedExceptions(): boolean;
  rescueWithHandler(exception: unknown): unknown;
}

export function isShowDetailedExceptions(): boolean {
  return false;
}

/** @internal */
export async function processAction(this: RescueHost, ...args: unknown[]): Promise<unknown> {
  try {
    return await rbCallSuper(this, processAction, ...args);
  } catch (exception) {
    if (throwDataP(exception)) throw exception;
    this.request.env["action_dispatch.show_detailed_exceptions"] ||=
      this.isShowDetailedExceptions();
    const handled = await this.rescueWithHandler(exception);
    if (!rtest(handled)) throw exception;
    return handled;
  }
}

ActionController.Rescue = Rescue;
