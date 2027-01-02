import "../constants.middleware.generated.js";
import {
  CONTENT_TYPE,
  Request,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjClass, rbProcCall } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Http } from "../adapters/http.js";
import type { DSL } from "./dsl.js";
import { MessageVerifier } from "./message-verifier.js";

export interface MiddlewareOptions {
  envKey?: string;
  signatureTolerance?: number | null;
}

export class Middleware {
  static readonly WEBHOOK_PATH = /^\/webhooks\/?\n?$/;
  static readonly ROOT_PATH = /^\/\n?$/;
  static readonly DEFAULT_SIGNATURE_TOLERANCE = 60 * 5;

  /** @internal */
  private _app: RackApp | RackMiddleware;
  /** @internal */
  private _envKey: string;
  /** @internal */
  private _signatureTolerance: number | null;

  constructor(app: RackApp | RackMiddleware, options: MiddlewareOptions = {}) {
    this._app = app;
    this._envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";
    this._signatureTolerance = Object.hasOwn(options, "signatureTolerance")
      ? options.signatureTolerance!
      : Middleware.DEFAULT_SIGNATURE_TOLERANCE;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    return await rbObjDup(this).callBang(env);
  }

  async callBang(env: RackEnv): Promise<RackResponse> {
    const request = new Request(env);
    if (
      request.isPost() &&
      (Middleware.ROOT_PATH.test(request.pathInfo) ||
        Middleware.WEBHOOK_PATH.test(request.pathInfo))
    ) {
      let status = 200;
      const headers: Record<string, string> = {
        [CONTENT_TYPE]: "application/json",
      };
      let body = "{}";
      const payload = ((await request.body?.read()) ?? "") as string | Uint8Array;
      const signature = request.env["HTTP_FLIPPER_CLOUD_SIGNATURE"] as string;
      const flipper = fetch(env, this._envKey) as DSL;

      try {
        const messageVerifier = new MessageVerifier({ secret: flipper.syncSecret });
        if (messageVerifier.verify(payload, signature, { tolerance: this._signatureTolerance })) {
          try {
            await flipper.sync({ cacheBust: true });
            body = JSON.generate({
              groups: [...flipper.groupNames()].map((name) => ({ name })),
            });
          } catch (error) {
            if (error instanceof Http.Error) {
              status = toI(error.response.code) === 402 ? 402 : 500;
              headers["flipper-cloud-response-error-class"] = rbModName(rbObjClass(error))!;
              headers["flipper-cloud-response-error-message"] = error.message;
            } else {
              if (error instanceof Exception && !(error instanceof StandardError)) throw error;
              status = 500;
              headers["flipper-cloud-response-error-class"] = rbModName(rbObjClass(error))!;
              headers["flipper-cloud-response-error-message"] = (error as Error).message;
            }
          }
        }
      } catch (error) {
        if (!(error instanceof MessageVerifier.InvalidSignature)) throw error;
        status = 400;
      }

      return [status, headers, [body]];
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }
}
