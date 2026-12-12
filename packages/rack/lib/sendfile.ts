import { hashAset } from "@blazetrails/ruby-compat/hash";
import type { RackHeaders } from "./index.js";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrSub } from "@blazetrails/ruby-compat/string/sub";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { RACK_ERRORS } from "./constants.js";
import type { RackApp } from "./mock-request.js";
import { BodyProxy } from "./body-proxy.js";
import { escapePath } from "./utils.js";
import { Rack } from "./namespaces.js";

export class Sendfile {
  private app: RackApp | { call: RackApp };
  private _variation: string | null;
  private mappings: [RegExp, string][];

  constructor(
    app: RackApp | { call: RackApp },
    variation?: string | null,
    mappings?: [string, string][],
  ) {
    this.app = app;
    this._variation = variation ?? null;
    this.mappings = (mappings || []).map(([internal, external]) => [
      new RegExp("^" + internal, "i"),
      external,
    ]);
  }

  async call(env: Record<string, any>): Promise<[number, RackHeaders, any]> {
    const response = await (rbProcCall(this.app, env) as ReturnType<RackApp>);
    const [, headers, body] = response;

    if (rbObjRespondTo(body, "toPath")) {
      const type = this.variation(env);
      if (type != null && /x-accel-redirect/i.test(type)) {
        const path = File.expandPath(body.toPath());
        const url = this.mapAccelPath(env, path);
        if (url != null) {
          hashAset(headers, "content-length", "0");
          hashAset(headers, type.toLowerCase(), escapePath(url).replace(/\?/g, "%3F"));
          const obody = body;
          response[2] = new BodyProxy([], () => {
            if (rbObjRespondTo(obody, "close")) return obody.close();
          });
        } else {
          env[RACK_ERRORS].puts("x-accel-mapping header missing");
        }
      } else if (type != null && /x-sendfile|x-lighttpd-send-file/i.test(type)) {
        const path = File.expandPath(body.toPath());
        hashAset(headers, "content-length", "0");
        hashAset(headers, type.toLowerCase(), path);
        const obody = body;
        response[2] = new BodyProxy([], () => {
          if (rbObjRespondTo(obody, "close")) return obody.close();
        });
      } else if (type === "" || type == null) {
        /** @empty */
      } else {
        env[RACK_ERRORS].puts(`Unknown x-sendfile variation: "${type}"`);
      }
    }

    return response;
  }

  /** @internal */
  private variation(env: Record<string, any>): string | null {
    return this._variation ?? env["sendfile.type"] ?? null;
  }

  /** @internal */
  private xAccelMapping(env: Record<string, any>): string | null {
    if (!(this._variation != null && /x-accel-redirect/i.test(this._variation))) return null;
    if (this.mappings.length !== 0) return null;

    return env["HTTP_X_ACCEL_MAPPING"] ?? null;
  }

  /** @internal */
  private mapAccelPath(env: Record<string, any>, path: string): string | undefined {
    let mapping: [RegExp, string] | string | undefined = this.mappings.find(([internal]) =>
      internal.test(path),
    );
    if (mapping !== undefined) {
      return rbStrSub({ string: path }, ...mapping);
    } else if ((mapping = this.xAccelMapping(env) ?? undefined) != null) {
      for (const m of mapping.split(",").map((s) => s.trim())) {
        const [internal, external] = m.split("=", 2).map((s) => s.trim());
        const newPath = rbStrSub(
          { string: path },
          new RegExp("^" + regexpEscape(internal), "i"),
          external,
        );
        if (newPath !== path) return newPath;
      }
      return path;
    }
    return undefined;
  }
}

Rack.Sendfile = Sendfile;
