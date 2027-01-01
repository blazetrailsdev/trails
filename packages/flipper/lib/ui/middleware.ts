import { Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Flipper } from "../flipper.js";
import type { FlipperInstance } from "../middleware/setup-env.js";
import { ActionCollection } from "./action-collection.js";
import { File } from "./actions/file.js";
import { Configuration } from "./configuration.js";

export interface MiddlewareOptions {
  envKey?: string;
  flipper?: FlipperInstance | (() => FlipperInstance) | null;
  bannerText?: string | null;
  bannerClass?: string | null;
}

export class Middleware {
  static readonly BANNER_ENV_KEY = "flipper.ui.banner";

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _envKey: string;
  /** @internal */
  _flipper: MiddlewareOptions["flipper"];
  /** @internal */
  private _banner: { text?: string; class?: string };
  /** @internal */
  private _actionCollection: ActionCollection;

  constructor(app: RackApp, options: MiddlewareOptions = {}) {
    this._app = app;
    this._envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";
    this._flipper = Object.hasOwn(options, "flipper") ? options.flipper : Flipper;
    this._banner = {};
    if (options.bannerText != null) this._banner.text = options.bannerText;
    const bannerClass = options.bannerClass;
    if (bannerClass != null) {
      this._banner.class = Configuration.validateBannerClass(bannerClass);
    }

    this._actionCollection = new ActionCollection();

    this._actionCollection.add(File);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    return await rbObjDup(this).callBang(env);
  }

  async callBang(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const actionClass = this._actionCollection.actionForRequest(request);

    if (actionClass == null) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } else {
      if (Object.keys(this._banner).length > 0) env[Middleware.BANNER_ENV_KEY] = this._banner;
      const flipper = fetch(
        env,
        this._envKey,
        block(() => Flipper),
      ) as FlipperInstance;
      return await actionClass.run(flipper, request);
    }
  }
}
