import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./encryption.js";
import * as m1 from "./errors.js";
import * as m2 from "./request.js";
import * as m3 from "./vapid-key.js";

defineConstants([
  [() => m1, "ConfigurationError", "WebPush::ConfigurationError"],
  [() => m0, "Encryption", "WebPush::Encryption"],
  [() => m1, "Error", "WebPush::Error"],
  [() => m1, "ExpiredSubscription", "WebPush::ExpiredSubscription"],
  [() => m1, "InvalidSubscription", "WebPush::InvalidSubscription"],
  [() => m1, "PayloadTooLarge", "WebPush::PayloadTooLarge"],
  [() => m1, "PushServiceError", "WebPush::PushServiceError"],
  [() => m2, "Request", "WebPush::Request"],
  [() => m1, "ResponseError", "WebPush::ResponseError"],
  [() => m1, "TooManyRequests", "WebPush::TooManyRequests"],
  [() => m1, "Unauthorized", "WebPush::Unauthorized"],
  [() => m3, "VapidKey", "WebPush::VapidKey"],
]);
