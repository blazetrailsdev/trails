import { Rack } from "@blazetrails/rack";
import { VERSION } from "./contrib/version.js";

export const Contrib = {
  /** @noRailsEquivalent PERMANENT */
  VERSION,

  release(): string {
    return VERSION;
  },
};

Rack.Contrib = Contrib;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Contrib?: typeof Contrib;
  }
}

export { Access } from "./contrib/access.js";
export { Backstage } from "./contrib/backstage.js";
export { BounceFavicon } from "./contrib/bounce-favicon.js";
export { CommonCookies } from "./contrib/common-cookies.js";
export { Cookies } from "./contrib/cookies.js";
export { CSSHTTPRequest } from "./contrib/csshttprequest.js";
export { Deflect, type DeflectOptions } from "./contrib/deflect.js";
export { EnforceValidEncoding } from "./contrib/enforce-valid-encoding.js";
export { ExpectationCascade } from "./contrib/expectation-cascade.js";
export { HostMeta, type LinkConfig } from "./contrib/host-meta.js";
export { GarbageCollector } from "./contrib/garbagecollector.js";
export { JSONP } from "./contrib/jsonp.js";
export { JSONBodyParser } from "./contrib/json-body-parser.js";
export { LazyConditionalGet } from "./contrib/lazy-conditional-get.js";
export { LighttpdScriptNameFix } from "./contrib/lighttpd-script-name-fix.js";
export { Locale } from "./contrib/locale.js";
export { MailExceptions } from "./contrib/mailexceptions.js";
export { PostBodyContentTypeParser } from "./contrib/post-body-content-type-parser.js";
export { ProcTitle } from "./contrib/proctitle.js";
export { Profiler, type ProfilerOptions } from "./contrib/profiler.js";
export { ResponseHeaders } from "./contrib/response-headers.js";
export { RouteExceptions } from "./contrib/route-exceptions.js";
export { Signals } from "./contrib/signals.js";
export { SimpleEndpoint } from "./contrib/simple-endpoint.js";
export { TimeZone } from "./contrib/time-zone.js";
export { Evil } from "./contrib/evil.js";
export { Callbacks } from "./contrib/callbacks.js";
export { NestedParams } from "./contrib/nested-params.js";
export { Config } from "./contrib/config.js";
export { Runtime } from "./contrib/runtime.js";
export { NotFound } from "./contrib/not-found.js";
export { ResponseCache } from "./contrib/response-cache.js";
export { RelativeRedirect } from "./contrib/relative-redirect.js";
export { StaticCache, type StaticCacheOptions } from "./contrib/static-cache.js";
export { TryStatic } from "./contrib/try-static.js";
export { Printout } from "./contrib/printout.js";

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Contrib, null, "Rack::Contrib"]]);
