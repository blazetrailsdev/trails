import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import type { RackHeaders } from "./index.js";
import { rbCheckArrayType } from "@blazetrails/ruby-compat/array";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { CONTENT_LENGTH, TRANSFER_ENCODING, STATUS_WITH_NO_ENTITY_BODY } from "./constants.js";
import type { RackApp } from "./mock-request.js";
import { Rack } from "./namespaces.js";

export class ContentLength {
  private app: RackApp | { call: RackApp };

  constructor(app: RackApp | { call: RackApp }) {
    this.app = app;
  }

  async call(env: Record<string, any>): Promise<[number, RackHeaders, any]> {
    const response = await (rbProcCall(this.app, env) as ReturnType<RackApp>);
    const [status, headers] = response;
    let [, , body] = response;

    if (
      !Object.hasOwn(STATUS_WITH_NO_ENTITY_BODY, status) &&
      !hashAref(headers, CONTENT_LENGTH) &&
      !hashAref(headers, TRANSFER_ENCODING) &&
      rbObjRespondTo(body, "toAry")
    ) {
      response[2] = body = rbCheckArrayType(body) as Array<string | Uint8Array>;
      const totalSize = body.reduce(
        (sum: number, chunk: string | Uint8Array) => sum + Buffer.byteLength(chunk),
        0,
      );
      hashAset(headers, CONTENT_LENGTH, String(totalSize));
    }

    return response;
  }
}

Rack.ContentLength = ContentLength;
