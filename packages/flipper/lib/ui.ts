import { CONTENT_TYPE, Builder, Head, MethodOverride, type RackApp } from "@blazetrails/rack";
import { AuthenticityToken, Protection } from "@blazetrails/rack-protection";
import "@blazetrails/rack-session";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Flipper } from "./flipper.js";
import { SetupEnv, type FlipperInstance } from "./middleware/setup-env.js";
import { ActionCollection } from "./ui/action-collection.js";
import { Action, SANITIZE_LIST } from "./ui/action.js";
import { File } from "./ui/actions/file.js";
import { Option } from "./ui/configuration/option.js";
import { Configuration } from "./ui/configuration.js";
import { Feature } from "./ui/decorators/feature.js";
import { Error, RequestMethodNotSupported } from "./ui/error.js";
import { Middleware } from "./ui/middleware.js";
import { Util } from "./ui/util.js";

const __FILE__ = decodeURIComponent(new URL(import.meta.url).pathname);

export interface UIOptions {
  envKey?: string;
  rackProtection?: ConstructorParameters<typeof AuthenticityToken>[1];
  bannerText?: string | null;
  bannerClass?: string | null;
}

export class UI {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly SANITIZE_LIST: typeof SANITIZE_LIST = SANITIZE_LIST;
  static readonly Action: typeof Action = Action;
  static readonly ActionCollection: typeof ActionCollection = ActionCollection;
  /** @noRailsEquivalent PERMANENT */
  static readonly Actions = { File };
  static readonly Configuration: typeof Configuration = Configuration;
  /** @noRailsEquivalent PERMANENT */
  static readonly Decorators = { Feature };
  static readonly Error: typeof Error = Error;
  static readonly Middleware: typeof Middleware = Middleware;
  static readonly Option: typeof Option = Option;
  static readonly RequestMethodNotSupported: typeof RequestMethodNotSupported =
    RequestMethodNotSupported;
  static readonly Util: typeof Util = Util;

  /** @internal */
  private static _root?: Pathname;
  /** @internal */
  private static _configuration?: Configuration;

  static get root(): Pathname {
    return (this._root ??= new Pathname(__FILE__).dirname().expandPath().join("ui"));
  }

  static app(
    flipper: FlipperInstance | (() => FlipperInstance) | null = null,
    options: UIOptions = {},
    block?: (builder: Builder) => void,
  ): RackApp {
    const envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";
    const rackProtectionOptions = Object.hasOwn(options, "rackProtection")
      ? options.rackProtection!
      : {};

    let app: RackApp = async () => [200, { [CONTENT_TYPE]: "text/html" }, [""]];
    const builder = new Builder();
    if (block) block(builder);
    builder.use(Head);

    if (Object.keys(rackProtectionOptions).length === 0) {
      builder.use(AuthenticityToken);
    } else {
      builder.use(Protection, rackProtectionOptions);
    }

    builder.use(MethodOverride);
    builder.use(SetupEnv, flipper, { envKey });
    builder.use(Middleware, {
      flipper,
      envKey,
      bannerText: options.bannerText,
      bannerClass: options.bannerClass,
    });
    builder.run(app);
    app = builder.toApp() as RackApp;
    Object.defineProperty(app, "inspect", { value: () => rbInspect(this) });
    return app;
  }

  static configure<T>(block: (config: Configuration) => T): T {
    return block(this.configuration);
  }

  static get configuration(): Configuration {
    return (this._configuration ??= new Configuration());
  }
}

constSet(Flipper, "UI", UI);

declare module "./flipper.js" {
  namespace Flipper {
    let UI: typeof import("./ui.js").UI | undefined;
  }
}
