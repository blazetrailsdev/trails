import { hashAref, hashAset, hashDelete, hasKey } from "@blazetrails/ruby-compat/hash";
import type { RackHeaders } from "./index.js";
import { File } from "@blazetrails/ruby-compat/file";
import { GzipWriter } from "@blazetrails/ruby-compat/zlib-adapter";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Time } from "@blazetrails/date";
import { BodyProxy } from "./body-proxy.js";
import { Request } from "./request.js";
import * as Utils from "./utils.js";
import {
  CACHE_CONTROL,
  CONTENT_TYPE,
  CONTENT_LENGTH,
  STATUS_WITH_NO_ENTITY_BODY,
} from "./constants.js";
import { Rack } from "./namespaces.js";

export interface DeflaterOptions {
  include?: string[];
  if?: (env: Record<string, any>, status: number, headers: RackHeaders, body: any) => boolean;
  sync?: boolean | null;
}

export class Deflater {
  private app: any;
  private compressibleTypes: string[] | null;
  private condition:
    | ((env: Record<string, any>, status: number, headers: RackHeaders, body: any) => boolean)
    | null;
  private sync: boolean | null;

  constructor(app: any, options: DeflaterOptions = {}) {
    this.app = app;
    this.compressibleTypes = options.include || null;
    this.condition = options.if || null;
    this.sync = options.sync !== undefined ? options.sync : true;
  }

  async call(env: Record<string, any>): Promise<[number, Record<string, any>, any]> {
    const response = (await (rbProcCall(this.app, env) as ReturnType<typeof this.app>)) as [
      number,
      RackHeaders,
      any,
    ];
    const [status, headers, body] = response;

    if (!this.shouldDeflate(env, status, headers, body)) {
      return response;
    }

    const request = new Request(env);

    const encoding = Utils.selectBestEncoding(["gzip", "identity"], request.acceptEncoding);

    const varyHeader = String(hashAref(headers, "vary") ?? "");
    const vary = varyHeader === "" ? [] : varyHeader.split(",").map((v) => v.trim());
    if (!vary.includes("*") && !vary.some((v) => v.toLowerCase() === "accept-encoding")) {
      vary.push("Accept-Encoding");
      hashAset(headers, "vary", vary.join(","));
    }

    switch (encoding) {
      case "gzip": {
        hashAset(headers, "content-encoding", "gzip");
        hashDelete(headers, CONTENT_LENGTH);
        let mtime = hashAref(headers, "last-modified") as any;
        if (mtime) mtime = Time.httpdate(mtime).toI();
        response[2] = new GzipStream(body, mtime, this.sync);
        return response;
      }
      case "identity":
        return response;
      default: {
        const message = `An acceptable encoding for the requested resource ${request.fullpath} could not be found.`;
        const bp = new BodyProxy([message], () => {
          if (typeof body?.close === "function") return body.close();
        });
        return [
          406,
          { [CONTENT_TYPE]: "text/plain", [CONTENT_LENGTH]: String(message.length) },
          bp,
        ];
      }
    }
  }

  private shouldDeflate(
    env: Record<string, any>,
    status: number,
    headers: RackHeaders,
    body: any,
  ): boolean {
    if (
      Object.hasOwn(STATUS_WITH_NO_ENTITY_BODY, status) ||
      /\bno-transform\b/.test(String(hashAref(headers, CACHE_CONTROL) ?? "")) ||
      (hashAref(headers, "content-encoding") != null &&
        !/\bidentity\b/.test(hashAref(headers, "content-encoding") as string))
    ) {
      return false;
    }

    if (
      this.compressibleTypes &&
      !(
        hasKey(headers, CONTENT_TYPE) &&
        this.compressibleTypes.includes(/[^;]*/.exec(hashAref(headers, CONTENT_TYPE) as string)![0])
      )
    ) {
      return false;
    }
    if (this.condition && !this.condition.call(undefined, env, status, headers, body)) return false;
    if (hashAref(headers, CONTENT_LENGTH) === "0") return false;
    return true;
  }
}

export class GzipStream {
  static readonly BUFFER_LENGTH = 128 * 1_024;

  private body: any;
  private mtime: number | null | undefined;
  private sync: boolean | null;
  private writer!: (data: Uint8Array) => void;

  constructor(body: any, mtime: number | null | undefined, sync: boolean | null) {
    this.body = body;
    this.mtime = mtime;
    this.sync = sync;
  }

  async each(block: (data: Uint8Array) => void): Promise<void> {
    this.writer = block;
    const gzip = new GzipWriter(this);
    if (this.mtime) gzip.mtime = this.mtime;
    try {
      if (this.body instanceof File) {
        let part: Uint8Array | null;
        while ((part = this.body.read(GzipStream.BUFFER_LENGTH)) != null) {
          gzip.write(part);
          if (this.sync) await gzip.flush();
        }
      } else {
        let flushed: Promise<void> | undefined;
        const block = (part: string | Uint8Array): Promise<void> | undefined => {
          if (part.length === 0) return;
          gzip.write(typeof part === "string" ? new TextEncoder().encode(part) : part);
          if (this.sync) {
            flushed = flushed ? flushed.then(() => gzip.flush()) : gzip.flush();
            return flushed;
          }
        };
        if (Symbol.asyncIterator in this.body || Symbol.iterator in this.body) {
          for await (const part of this.body) await block(part);
        } else {
          await this.body.each(block);
        }
        await flushed;
      }
    } finally {
      await gzip.finish();
    }
  }

  write(data: Uint8Array): void {
    this.writer.call(undefined, data);
  }

  close(): void | Promise<void> {
    if (typeof this.body.close === "function") return this.body.close();
  }
}

Rack.Deflater = Deflater;
