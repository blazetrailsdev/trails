import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { Request } from "./request.js";
import { eachPair } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { KeyError } from "@blazetrails/ruby-compat/key-error";

const CGI_VARIABLES = new Set([
  "AUTH_TYPE",
  "CONTENT_LENGTH",
  "CONTENT_TYPE",
  "GATEWAY_INTERFACE",
  "HTTPS",
  "PATH_INFO",
  "PATH_TRANSLATED",
  "QUERY_STRING",
  "REMOTE_ADDR",
  "REMOTE_HOST",
  "REMOTE_IDENT",
  "REMOTE_USER",
  "REQUEST_METHOD",
  "SCRIPT_NAME",
  "SERVER_NAME",
  "SERVER_PORT",
  "SERVER_PROTOCOL",
  "SERVER_SOFTWARE",
]);

const HTTP_HEADER = /^[A-Za-z0-9-]+$/;

/** @internal */
function envName(key: string): string {
  key = rbObjAsString(key);
  if (HTTP_HEADER.test(key)) {
    key = key.toUpperCase();
    key = key.replace(/-/g, "_");
    if (!CGI_VARIABLES.has(key)) key = "HTTP_" + key;
  }
  return key;
}

export class Headers {
  static readonly DEFAULT: object = {};

  private _req: Request;

  constructor(request: Request) {
    this._req = request;
  }

  get env(): Record<string, unknown> {
    return { ...(this._req.env as Record<string, unknown>) };
  }

  get(key: string): unknown {
    return this._req.getHeader(envName(rbObjAsString(key)));
  }

  set(key: string, value: unknown): void {
    this._req.setHeader(envName(rbObjAsString(key)), value);
  }

  static fromHash(hash: Record<string, unknown>): Headers {
    return new Headers(new Request(hash));
  }

  add(key: string, value: unknown): void {
    this._req.addHeader(envName(rbObjAsString(key)), value);
  }

  isKey(key: string): boolean {
    return this._req.hasHeader(envName(rbObjAsString(key)));
  }

  isInclude(key: string): boolean {
    return this.isKey(key);
  }

  fetch(key: string, defaultValue: unknown = Headers.DEFAULT, block?: () => unknown): unknown {
    return this._req.fetchHeader(envName(key), () => {
      if (defaultValue !== Headers.DEFAULT) return defaultValue;
      if (block) return block();
      throw new KeyError(key);
    });
  }

  each(fn: (pair: [string, unknown]) => void): void {
    this._req.eachHeader((key, value) => fn([key, value]));
  }

  merge(headersOrEnv: Record<string, unknown> | Headers): Headers {
    const headers = rbObjDup(this._req).headers;
    headers.mergeBang(headersOrEnv);
    return headers;
  }

  mergeBang(headersOrEnv: Record<string, unknown> | Headers): Record<string, unknown> | Headers {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- headersOrEnv may be a Headers, which eachPair dispatches on
    eachPair(headersOrEnv as Record<string, unknown>, (key, value) => {
      this._req.setHeader(envName(rbObjAsString(key)), value);
    });
    return headersOrEnv;
  }
}
