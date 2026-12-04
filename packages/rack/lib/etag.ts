import { hashAref, hashAset, hasKey } from "@blazetrails/ruby-compat/hash";
import type { RackHeaders } from "./index.js";
import { ETAG, CACHE_CONTROL } from "./constants.js";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { rbCheckArrayType } from "@blazetrails/ruby-compat/array";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import type { RackApp } from "./mock-request.js";
import { Rack } from "./namespaces.js";

const DEFAULT_CACHE_CONTROL = "max-age=0, private, must-revalidate";

export class ETag {
  private app: RackApp | { call: RackApp };
  private noCacheControl: string | null;
  private cacheControl: string | null;

  constructor(
    app: RackApp | { call: RackApp },
    noCacheControl?: string | null,
    cacheControl?: string | null,
  ) {
    this.app = app;
    this.noCacheControl = noCacheControl ?? null;
    this.cacheControl = arguments.length < 3 ? DEFAULT_CACHE_CONTROL : (cacheControl ?? null);
  }

  async call(env: Record<string, any>): Promise<[number, RackHeaders, any]> {
    const response = await (rbProcCall(this.app, env) as ReturnType<RackApp>);
    const [status, headers] = response;
    let [, , body] = response;

    let digest: string | null = null;

    if (this.etagStatus(status) && rbObjRespondTo(body, "toAry") && !this.skipCaching(headers)) {
      body = rbCheckArrayType(body) as Array<string | Uint8Array>;
      digest = this.digestBody(body);
      if (digest) hashAset(headers, ETAG, `W/"${digest}"`);

      response[2] = body;
    }

    if (!hashAref(headers, CACHE_CONTROL)) {
      if (digest) {
        if (this.cacheControl) hashAset(headers, CACHE_CONTROL, this.cacheControl);
      } else {
        if (this.noCacheControl) hashAset(headers, CACHE_CONTROL, this.noCacheControl);
      }
    }

    return response;
  }

  /** @internal */
  private etagStatus(status: number): boolean {
    return status === 200 || status === 201;
  }

  /** @internal */
  private skipCaching(headers: RackHeaders): boolean {
    return hasKey(headers, ETAG) || hasKey(headers, "last-modified");
  }

  /** @internal */
  private digestBody(body: Array<string | Uint8Array>): string | null {
    let digest: ReturnType<typeof Digest.SHA256.new> | null = null;

    for (const part of body) {
      if (part.length > 0) (digest ??= Digest.SHA256.new()).update(part);
    }

    return digest && digest.hexdigest().substring(0, 32);
  }
}

Rack.ETag = ETag;
