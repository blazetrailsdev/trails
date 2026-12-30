import { camelize, underscore } from "@blazetrails/activesupport";
import { slice } from "@blazetrails/ruby-compat/hash";
import { classModule, reopenable } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import {
  rbClassInstanceMethods,
  rbFSend,
  rbModRemoveMethod,
} from "@blazetrails/ruby-compat/object";
import { Devise } from "../namespaces.js";
import "../modules.js";

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      newSessionPath(resourceOrScope: unknown, ...args: unknown[]): string;
      newRegistrationPath(resourceOrScope: unknown, ...args: unknown[]): string;
    }
  }
}

type RouteName =
  | "session"
  | "newSession"
  | "destroySession"
  | "password"
  | "newPassword"
  | "editPassword"
  | "registration"
  | "newRegistration"
  | "editRegistration"
  | "cancelRegistration"
  | "confirmation"
  | "newConfirmation"
  | "unlock"
  | "newUnlock";

type UrlHelperMethods = Record<
  `${RouteName}${"Path" | "Url"}`,
  (resourceOrScope: unknown, ...args: unknown[]) => string
>;

declare module "@blazetrails/actionview" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Base extends UrlHelperMethods {}
}

export class UrlHelpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly [reopenable] = true;

  /** @internal */
  private __deviseRouteContext?: unknown;

  static removeHelpersBang(): void {
    for (const method of rbClassInstanceMethods(this)
      .map(String)
      .filter((m) => /(Url|Path)$/.test(m))) {
      rbModRemoveMethod(this, method);
    }
  }

  /** @inventedArm underscore — PERMANENT */
  static generateHelpersBang(routes: Record<string, (string | null)[]> | null = null): void {
    routes ??= (() => {
      const mappings = [
        ...new Set(
          Object.values(Devise.mappings)
            .map((m) => m.usedHelpers)
            .flat(),
        ),
      ];
      return slice(Devise.URL_HELPERS, ...mappings);
    })();

    for (const [moduleName, actions] of Object.entries(routes)) {
      for (const pathOrUrl of ["path", "url"]) {
        for (const _action of actions) {
          const action = _action ? `${_action}_` : "";
          const method = camelize(`${action}${underscore(moduleName)}_${pathOrUrl}`, "lower");

          rbModDefineMethod(
            this,
            method,
            function (this: UrlHelpers, resourceOrScope: unknown, ...args: unknown[]) {
              const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
              const routerName = Devise.mappings[scope].routerName;
              const context = routerName ? rbFSend(this, routerName) : this._deviseRouteContext();
              return rbFSend(
                context,
                camelize(`${action}${scope}_${underscore(moduleName)}_${pathOrUrl}`, "lower"),
                ...args,
              );
            },
          );
        }
      }
    }
  }

  /** @internal */
  private _deviseRouteContext(): unknown {
    return (this.__deviseRouteContext ??= rbFSend(this, Devise.availableRouterName()));
  }
}

UrlHelpers.generateHelpersBang(Devise.URL_HELPERS);

Devise.Controllers.UrlHelpers = UrlHelpers;
