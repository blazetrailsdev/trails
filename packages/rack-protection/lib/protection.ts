import { Builder, Rack, type RackApp } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";

import { AuthenticityToken } from "./authenticity-token.js";
import { type Options } from "./base.js";
import { ContentSecurityPolicy } from "./content-security-policy.js";
import { CookieTossing } from "./cookie-tossing.js";
import { EscapedParams } from "./escaped-params.js";
import { FormToken } from "./form-token.js";
import { FrameOptions } from "./frame-options.js";
import { HttpOrigin } from "./http-origin.js";
import { IPSpoofing } from "./ip-spoofing.js";
import { JsonCsrf } from "./json-csrf.js";
import { PathTraversal } from "./path-traversal.js";
import { ReferrerPolicy } from "./referrer-policy.js";
import { RemoteReferrer } from "./remote-referrer.js";
import { RemoteToken } from "./remote-token.js";
import { SessionHijacking } from "./session-hijacking.js";
import { StrictTransport } from "./strict-transport.js";
import { XSSHeader } from "./xss-header.js";
import * as Protection from "./protection.js";

export { AuthenticityToken } from "./authenticity-token.js";
export { Base } from "./base.js";
export { CookieTossing } from "./cookie-tossing.js";
export { ContentSecurityPolicy } from "./content-security-policy.js";
export { EscapedParams } from "./escaped-params.js";
export { FormToken } from "./form-token.js";
export { FrameOptions } from "./frame-options.js";
export { HostAuthorization } from "./host-authorization.js";
export { HttpOrigin } from "./http-origin.js";
export { IPSpoofing } from "./ip-spoofing.js";
export { JsonCsrf } from "./json-csrf.js";
export { PathTraversal } from "./path-traversal.js";
export { ReferrerPolicy } from "./referrer-policy.js";
export { RemoteReferrer } from "./remote-referrer.js";
export { RemoteToken } from "./remote-token.js";
export { SessionHijacking } from "./session-hijacking.js";
export { StrictTransport } from "./strict-transport.js";
export { XSSHeader } from "./xss-header.js";

function _new(app: RackApp, options: Options = {}): RackApp {
  let except = rbFArray(options.except);
  const useThese = rbFArray(options.use);

  const withoutSession = Object.hasOwn(options, "withoutSession") ? options.withoutSession : false;
  if (withoutSession != null && withoutSession !== false) {
    except = [...except, "remoteToken"];
  }

  return new Builder(null, {}, (builder) => {
    if (!except.includes("pathTraversal")) builder.use(PathTraversal, options);

    if (useThese.includes("referrerPolicy")) builder.use(ReferrerPolicy, options);
    if (useThese.includes("strictTransport")) builder.use(StrictTransport, options);

    if (useThese.includes("authenticityToken")) builder.use(AuthenticityToken, options);
    if (useThese.includes("contentSecurityPolicy")) builder.use(ContentSecurityPolicy, options);
    if (useThese.includes("cookieTossing")) builder.use(CookieTossing, options);
    if (useThese.includes("escapedParams")) builder.use(EscapedParams, options);
    if (useThese.includes("formToken")) builder.use(FormToken, options);
    if (useThese.includes("remoteReferrer")) builder.use(RemoteReferrer, options);
    if (useThese.includes("sessionHijacking")) builder.use(SessionHijacking, options);

    if (!except.includes("frameOptions")) builder.use(FrameOptions, options);
    if (!except.includes("httpOrigin")) builder.use(HttpOrigin, options);
    if (!except.includes("ipSpoofing")) builder.use(IPSpoofing, options);
    if (!except.includes("jsonCsrf")) builder.use(JsonCsrf, options);
    if (!except.includes("remoteToken")) builder.use(RemoteToken, options);
    if (!except.includes("xssHeader")) builder.use(XSSHeader, options);
    builder.run(app);
  }).toApp() as RackApp;
}
export { _new as new };

Rack.Protection = Protection;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Protection?: typeof Protection;
  }
}
