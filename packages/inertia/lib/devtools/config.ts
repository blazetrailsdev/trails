import { underscore } from "@blazetrails/activesupport";
import { kernelFloat } from "@blazetrails/ruby-compat/kernel-float";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Authorize = (this: any, controller: any) => unknown;

export interface ConfigOptions {
  enabled: unknown;
  except: string | RegExp | readonly (string | RegExp)[] | null;
  storagePath: string;
  ttl: number;
  limit: number;
  authorize: Authorize | null;
  baseController: string;
  redactKeys: readonly string[];
  redactHeaders: readonly string[];
  componentPaths: string | readonly string[] | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Config extends ConfigOptions {}

export class Config {
  static readonly DEFAULTS: Readonly<ConfigOptions> = Object.freeze({
    enabled: null,
    except: Object.freeze([]),

    storagePath: "tmp/inertia-devtools",
    ttl: 24,
    limit: 100,

    authorize: null,
    baseController: "ActionController::API",

    redactKeys: Object.freeze([
      "password",
      "password_confirmation",
      "current_password",
      "token",
      "authenticity_token",
      "access_token",
      "refresh_token",
      "secret",
      "client_secret",
      "api_key",
    ]),
    redactHeaders: Object.freeze([
      "cookie",
      "set-cookie",
      "authorization",
      "proxy-authorization",
      "x-xsrf-token",
      "x-csrf-token",
    ]),

    componentPaths: Object.freeze([
      "app/frontend/pages",
      "app/frontend/Pages",
      "app/javascript/pages",
      "app/javascript/Pages",
    ]),
  });

  static readonly ENV_SETTINGS = Object.freeze(["enabled", "storagePath", "ttl", "limit"] as const);

  constructor() {
    for (const [name, default_] of Object.entries(Config.DEFAULTS)) {
      (this as unknown as Record<string, unknown>)[name] = default_;
    }
    for (const name of Config.ENV_SETTINGS) {
      const value = ENV[`INERTIA_DEVTOOLS_${underscore(name).toUpperCase()}`];
      if (value != null) {
        (this as unknown as Record<string, unknown>)[name] = this.cast(name, value);
      }
    }
  }

  isEnabled(): unknown {
    return this.enabled == null ? Trails.env.isDevelopment() : this.enabled;
  }

  async isAllows(controller: object | null | undefined): Promise<boolean> {
    if (!this.authorize) return Trails.env.isDevelopment();

    return controller != null && rtest(await this.authorize.call(controller, controller));
  }

  /** @internal */
  private cast(name: (typeof Config.ENV_SETTINGS)[number], value: string): unknown {
    switch (name) {
      case "ttl":
        return kernelFloat(value);
      case "limit":
        return kernelInteger(value, 10);
      case "enabled":
        return ["true", "false"].includes(value) ? value === "true" : value;
      default:
        return value;
    }
  }
}
