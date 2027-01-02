import {
  Builder,
  CONTENT_TYPE as RACK_CONTENT_TYPE,
  Deflater,
  Head,
  release,
  RewindableInput,
  type RackResponse,
} from "@blazetrails/rack";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Action } from "./api/action.js";
import { ActionCollection } from "./api/action-collection.js";
import { Error, RequestMethodNotSupported } from "./api/error.js";
import { ErrorResponse } from "./api/error-response.js";
import { JsonParams } from "./api/json-params.js";
import { Middleware } from "./api/middleware.js";
import { ParameterParsing } from "./api/parameter-parsing.js";
import { Feature } from "./api/v1/actions/feature.js";
import { Feature as FeatureDecorator } from "./api/v1/decorators/feature.js";
import { Gate as GateDecorator } from "./api/v1/decorators/gate.js";
import { Flipper } from "./flipper.js";
import type { FlipperInstance } from "./middleware/setup-env.js";

export interface ApiOptions {
  envKey?: string;
  useRewindableMiddleware?: boolean;
}

export class Api {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly CONTENT_TYPE = "application/json";

  static readonly Action: typeof Action = Action;
  static readonly ActionCollection: typeof ActionCollection = ActionCollection;
  static readonly Error: typeof Error = Error;
  static readonly ErrorResponse: typeof ErrorResponse = ErrorResponse;
  static readonly JsonParams: typeof JsonParams = JsonParams;
  static readonly Middleware: typeof Middleware = Middleware;
  static readonly ParameterParsing: typeof ParameterParsing = ParameterParsing;
  static readonly RequestMethodNotSupported: typeof RequestMethodNotSupported =
    RequestMethodNotSupported;

  static readonly V1 = {
    Actions: { Feature },
    Decorators: { Feature: FeatureDecorator, Gate: GateDecorator },
  };

  static app(
    flipper: FlipperInstance | (() => FlipperInstance) | null = null,
    options: ApiOptions = {},
    blk?: (builder: Builder) => void,
  ): ReturnType<Builder["toApp"]> {
    const envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";
    const useRewindableMiddleware = fetch<boolean>(
      options as Record<string, unknown>,
      "useRewindableMiddleware",
      block(() => new Gem.Version(release()).compare(new Gem.Version("3.0.0"))! >= 0),
    );
    let app: ReturnType<Builder["toApp"]> = async (): Promise<RackResponse> => [
      404,
      { [RACK_CONTENT_TYPE]: this.CONTENT_TYPE },
      ["{}"],
    ];
    const builder = new Builder();
    if (blk) blk(builder);
    builder.use(Head);
    builder.use(Deflater);
    if (useRewindableMiddleware) builder.use(RewindableInput.Middleware);
    builder.use(JsonParams);
    builder.use(Flipper.Middleware.SetupEnv, flipper, { envKey });
    builder.use(Middleware, { envKey });
    builder.run(app);
    app = builder.toApp();
    return Object.assign(app, { inspect: () => rbInspect(this) });
  }
}

constSet(Flipper, "Api", Api);
constSet(Api, "V1", Api.V1);
constSet(Api.V1, "Actions", Api.V1.Actions);
constSet(Api.V1.Actions, "Feature", Feature);
constSet(Api.V1, "Decorators", Api.V1.Decorators);
constSet(Api.V1.Decorators, "Feature", FeatureDecorator);
constSet(Api.V1.Decorators, "Gate", GateDecorator);

declare module "./flipper.js" {
  namespace Flipper {
    let Api: typeof import("./api.js").Api | undefined;
  }
}
