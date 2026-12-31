export {
  ActionNotFound,
  type ActionCallback,
  type AroundCallback,
  type CallbackOptions,
} from "../abstract-controller/base.js";

export { Metal, MiddlewareStack, Middleware } from "./metal.js";

export { Base, type RenderOptions } from "./base.js";
export { DoubleRenderError } from "../abstract-controller/rendering.js";
export { API } from "./api.js";

export {
  Parameters,
  ParameterMissing,
  ExpectedParameterMissing,
  UnpermittedParameters,
  UnfilteredParameters,
  InvalidParameterKey,
  type StrongParameters,
} from "./metal/strong-parameters.js";

export {
  ActionControllerError,
  BadRequest,
  RenderError,
  RoutingError,
  UrlGenerationError,
  MethodNotAllowed,
  NotImplemented,
  MissingFile,
  SessionOverflowError,
  UnknownHttpMethod,
  UnknownFormat,
  RespondToMismatchError,
  MissingExactTemplate,
  TooManyRequests,
} from "./metal/exceptions.js";

export {
  OpenRedirectError,
  PathRelativeRedirectError,
  Redirecting,
  UnsafeRedirectError,
} from "./metal/redirecting.js";
export { UrlFor } from "./metal/url-for.js";
export { _routesIvar } from "../action-dispatch/routing/url-for.js";
export { DeprecatedEscapeJsonResponses, MissingRenderer, Renderers } from "./metal/renderers.js";
export { Collector, VariantCollector } from "./metal/mime-responds.js";
export { BrowserBlocker } from "./metal/allow-browser.js";
export { Options as ParamsWrapperOptions } from "./metal/params-wrapper.js";
export {
  InvalidAuthenticityToken,
  InvalidCrossOriginRequest,
  RequestForgeryProtection,
} from "./metal/request-forgery-protection.js";
export {
  Live,
  SSE,
  ClientDisconnected,
  Buffer as LiveBuffer,
  Response as LiveResponse,
} from "./metal/live.js";
export { HttpAuthentication } from "./metal/http-authentication.js";
export { Renderer } from "./renderer.js";
export { Deprecator, deprecator } from "./deprecator.js";
export { addRenderer, removeRenderer } from "./metal/renderers.js";
export { fragmentCacheKey } from "./caching.js";
export { FormBuilder, defaultFormBuilder } from "./form-builder.js";
export { assertTemplate, TemplateAssertions } from "./template-assertions.js";
export { LogSubscriber } from "./log-subscriber.js";
export { StructuredEventSubscriber } from "./structured-event-subscriber.js";
export { type HelpersPathControllerClass } from "./trailties/helpers.js";
import { onLoad } from "@blazetrails/activesupport";
import * as RailtiesHelpers from "./trailties/helpers.js";
import { ActionController } from "../namespaces.js";
export const Trailties = { Helpers: RailtiesHelpers };
export { helperAttr, helpersPath, setHelpersPath, modulesForHelpers } from "./metal/helpers.js";
export { ParameterEncoding } from "./metal/parameter-encoding.js";
export { DataStreaming } from "./metal/data-streaming.js";
ActionController.Trailties = Trailties;

export let TestCase: typeof ActionController.TestCase;
export type TestCase = InstanceType<typeof ActionController.TestCase>;
export let TestRequest: typeof ActionController.TestRequest;
export type TestRequest = InstanceType<typeof ActionController.TestRequest>;
onLoad("action_controller_test_case", () => {
  TestCase = ActionController.TestCase;
  TestRequest = ActionController.TestRequest;
});
