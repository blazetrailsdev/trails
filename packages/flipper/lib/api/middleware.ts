import {
  Request,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Flipper } from "../flipper.js";
import type { FlipperInstance } from "../middleware/setup-env.js";
import { ActionCollection } from "./action-collection.js";
import { Feature } from "./v1/actions/feature.js";

export class Middleware {
  /** @internal */
  private _app: RackApp | RackMiddleware;
  /** @internal */
  private _envKey: string;
  /** @internal */
  private _actionCollection: ActionCollection;

  constructor(app: RackApp | RackMiddleware, options: { envKey?: string } = {}) {
    this._app = app;
    this._envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";

    this._actionCollection = new ActionCollection();
    this._actionCollection.add(Feature);
  }

  async call(env: RackEnv): Promise<RackResponse> {
    return await rbObjDup(this).callBang(env);
  }

  async callBang(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    const actionClass = this._actionCollection.actionForRequest(request);
    env["flipper.action_class"] = actionClass;
    env["flipper.action_method"] = request.requestMethod.toLowerCase();

    if (actionClass == null) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } else {
      const flipper = fetch(
        env,
        this._envKey,
        block(() => Flipper),
      ) as FlipperInstance;
      return await actionClass.run(flipper, request);
    }
  }
}
