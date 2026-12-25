import {
  Headers,
  Rack,
  unescape,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { rbProcCall, rtest } from "@blazetrails/ruby-compat/object";

type PathProc = (env: RackEnv, res: RackResponse) => unknown;

export class ResponseCache {
  static readonly DEFAULT_PATH_PROC: PathProc = (env, res) => {
    let path = unescape(env["PATH_INFO"] as string);
    const headers = res[1];
    const contentType = hashAref(headers, "Content-Type") as string | null;

    let match: RegExpExecArray | null;
    if (!path.includes("..") && (match = /text\/((?:x|ht)ml|css)/.exec(contentType ?? ""))) {
      const type = match[1];
      if (!path.endsWith(`.${type}`)) path = `${path}.${type}`;
      if (type === "html" && File.basename(path) === ".html")
        path = File.join(File.dirname(path), "index.html");
      return path;
    }
    return null;
  };

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _cache: string | object;
  /** @internal */
  private _pathProc: PathProc;

  constructor(app: RackApp, cache: string | object, block?: PathProc) {
    if (cache === undefined) {
      throw new ArgumentError("wrong number of arguments (given 1, expected 2)");
    }
    this._app = app;
    this._cache = cache;
    this._pathProc = block ?? ResponseCache.DEFAULT_PATH_PROC;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    // eslint-disable-next-line prefer-const -- `headers` is reassigned
    let [status, headers, body] = (await rbProcCall(this._app, env)) as [number, Headers, RackBody];
    const headersKlass = Headers;
    headers = new headersKlass().merge(headers);

    let path: unknown;
    if (
      env["REQUEST_METHOD"] === "GET" &&
      env["QUERY_STRING"] === "" &&
      status === 200 &&
      rtest((path = await this._pathProc(env, [status, headers, body])))
    ) {
      if (typeof this._cache === "string") {
        path = File.join(this._cache, path as string);
        FileUtils.mkdirP(File.dirname(path as string));
        await File.open(path as string, "wb", async (f: File) => {
          for await (const c of body) f.write(c);
        });
      } else {
        await hashAset(this._cache, path as string, body);
      }
    }

    return [status, headers, body];
  }
}

Rack.ResponseCache = ResponseCache;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    ResponseCache?: typeof ResponseCache;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ResponseCache, null, "Rack::ResponseCache"]]);
