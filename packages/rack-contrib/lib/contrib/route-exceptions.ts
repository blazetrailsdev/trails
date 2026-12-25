import { Rack, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class RouteExceptions {
  static readonly ROUTES: [klass: unknown, to: string][] = [[Exception, "/error/internal"]];

  static readonly PATH_INFO = "rack.route_exceptions.path_info";
  static readonly EXCEPTION = "rack.route_exceptions.exception";
  static readonly RETURNED = "rack.route_exceptions.returned";

  static route(exception: unknown, to: string): [klass: unknown, to: string][] {
    const { ROUTES } = RouteExceptions;
    ROUTES.splice(0, ROUTES.length, ...ROUTES.filter(([k]) => k !== exception));
    ROUTES.push([exception, to]);
    return ROUTES;
  }

  /** @noRailsEquivalent PERMANENT */
  static set = RouteExceptions.route;

  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  async call(env: RackEnv, tryAgain = true): Promise<RackResponse> {
    let returned: RackResponse | null = null;
    try {
      returned = (await rbProcCall(this._app, env)) as RackResponse;
      return returned;
    } catch (exception) {
      if (throwDataP(exception)) throw exception;
      if (!tryAgain) throw exception;

      for (const [klass, to] of RouteExceptions.ROUTES) {
        if (
          !rbEqq(klass, exception) &&
          !(
            (klass === Exception || klass === StandardError) &&
            exception instanceof Error &&
            !(exception instanceof Exception)
          )
        )
          continue;
        return this.route(to, env, returned, exception);
      }

      throw exception;
    }
  }

  async route(
    to: string,
    env: RackEnv,
    returned: RackResponse | null,
    exception: unknown,
  ): Promise<RackResponse> {
    Object.assign(env, {
      [RouteExceptions.PATH_INFO]: env["PATH_INFO"],
      [RouteExceptions.EXCEPTION]: exception,
      [RouteExceptions.RETURNED]: returned,
    });

    env["PATH_INFO"] = to;

    return this.call(env, false);
  }
}

Rack.RouteExceptions = RouteExceptions;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    RouteExceptions?: typeof RouteExceptions;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => RouteExceptions, null, "Rack::RouteExceptions"]]);
