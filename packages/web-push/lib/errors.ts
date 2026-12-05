import { WebPush as WebPushSeat } from "./namespaces.js";
import { RuntimeError } from "@blazetrails/ruby-compat";
import type { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";

export class Error extends RuntimeError {}

export class ConfigurationError extends Error {}

type Response = InstanceType<typeof Net.HTTPResponse>;

export class ResponseError extends Error {
  readonly response: Response;
  readonly host: string | null;

  constructor(response: Response, host: string | null) {
    super(
      `host: ${rbObjAsString(host)}, ${rbInspect(response)}\nbody:\n${response.body instanceof Uint8Array ? new TextDecoder().decode(response.body) : rbObjAsString(response.body)}`,
    );
    this.response = response;
    this.host = host;
  }
}

export class InvalidSubscription extends ResponseError {}

export class ExpiredSubscription extends ResponseError {}

export class Unauthorized extends ResponseError {}

export class PayloadTooLarge extends ResponseError {}

export class TooManyRequests extends ResponseError {}

export class PushServiceError extends ResponseError {}

WebPushSeat.Error = Error;
WebPushSeat.ConfigurationError = ConfigurationError;
WebPushSeat.ResponseError = ResponseError;
WebPushSeat.InvalidSubscription = InvalidSubscription;
WebPushSeat.ExpiredSubscription = ExpiredSubscription;
WebPushSeat.Unauthorized = Unauthorized;
WebPushSeat.PayloadTooLarge = PayloadTooLarge;
WebPushSeat.TooManyRequests = TooManyRequests;
WebPushSeat.PushServiceError = PushServiceError;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ConfigurationError, null, "WebPush::ConfigurationError"],
  [() => Error, null, "WebPush::Error"],
  [() => ExpiredSubscription, null, "WebPush::ExpiredSubscription"],
  [() => InvalidSubscription, null, "WebPush::InvalidSubscription"],
  [() => PayloadTooLarge, null, "WebPush::PayloadTooLarge"],
  [() => PushServiceError, null, "WebPush::PushServiceError"],
  [() => ResponseError, null, "WebPush::ResponseError"],
  [() => TooManyRequests, null, "WebPush::TooManyRequests"],
  [() => Unauthorized, null, "WebPush::Unauthorized"],
]);
