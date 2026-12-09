import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./authenticity-token.js";
import * as m1 from "./base.js";
import * as m2 from "./content-security-policy.js";
import * as m3 from "./cookie-tossing.js";
import * as m4 from "./escaped-params.js";
import * as m5 from "./form-token.js";
import * as m6 from "./frame-options.js";
import * as m7 from "./host-authorization.js";
import * as m8 from "./http-origin.js";
import * as m9 from "./ip-spoofing.js";
import * as m10 from "./json-csrf.js";
import * as m11 from "./path-traversal.js";
import * as m12 from "./protection.js";
import * as m13 from "./referrer-policy.js";
import * as m14 from "./remote-referrer.js";
import * as m15 from "./remote-token.js";
import * as m16 from "./session-hijacking.js";
import * as m17 from "./strict-transport.js";
import * as m18 from "./xss-header.js";

defineConstants([
  [() => m12, null, "Rack::Protection"],
  [() => m0, "AuthenticityToken", "Rack::Protection::AuthenticityToken"],
  [() => m1, "Base", "Rack::Protection::Base"],
  [() => m2, "ContentSecurityPolicy", "Rack::Protection::ContentSecurityPolicy"],
  [() => m3, "CookieTossing", "Rack::Protection::CookieTossing"],
  [() => m4, "EscapedParams", "Rack::Protection::EscapedParams"],
  [() => m5, "FormToken", "Rack::Protection::FormToken"],
  [() => m6, "FrameOptions", "Rack::Protection::FrameOptions"],
  [() => m7, "HostAuthorization", "Rack::Protection::HostAuthorization"],
  [() => m8, "HttpOrigin", "Rack::Protection::HttpOrigin"],
  [() => m9, "IPSpoofing", "Rack::Protection::IPSpoofing"],
  [() => m10, "JsonCsrf", "Rack::Protection::JsonCsrf"],
  [() => m11, "PathTraversal", "Rack::Protection::PathTraversal"],
  [() => m13, "ReferrerPolicy", "Rack::Protection::ReferrerPolicy"],
  [() => m14, "RemoteReferrer", "Rack::Protection::RemoteReferrer"],
  [() => m15, "RemoteToken", "Rack::Protection::RemoteToken"],
  [() => m16, "SessionHijacking", "Rack::Protection::SessionHijacking"],
  [() => m17, "StrictTransport", "Rack::Protection::StrictTransport"],
  [() => m18, "XSSHeader", "Rack::Protection::XSSHeader"],
]);
