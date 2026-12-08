import { Request, Utils, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashReplace } from "@blazetrails/ruby-compat/hash";
import { extend } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbObjRespondTo, rbProcCall, TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";

import { Base } from "./base.js";

type Params = Record<string, unknown>;

interface Escaper {
  escapeUrl(str: string): string;
  escapeHtml(str: string): string;
  escapeJavascript(str: string): string;
}

export class EscapedParams extends Base {
  static escapeUrl: typeof Utils.escape;
  declare static escapeHtml: typeof Utils.escapeHtml;

  static {
    extend(this, Utils);
    this.escapeUrl = Utils.escape;
    this.defaultOptions({
      escape: "html",
      escaper: (TopLevel as { EscapeUtils?: Escaper }).EscapeUtils ?? this,
    });
  }

  /** @internal */
  protected _escaper: Escaper;
  /** @internal */
  protected _html: boolean;
  /** @internal */
  protected _javascript: boolean;
  /** @internal */
  protected _url: boolean;

  constructor(...args: ConstructorParameters<typeof Base>) {
    super(...args);

    const modes = rbFArray(this.options.escape);
    this._escaper = this.options.escaper;
    this._html = modes.includes("html");
    this._javascript = modes.includes("javascript");
    this._url = modes.includes("url");

    if (!(this._javascript && !rbObjRespondTo(this._escaper, "escapeJavascript"))) return;

    throw new RuntimeError("Use EscapeUtils for JavaScript escaping.");
  }

  override async call(env: RackEnv): Promise<RackResponse> {
    let request: Request | undefined;
    let getWas: Params | null = null;
    let postWas: Params | null = null;
    try {
      request = new Request(env);
      getWas = this.handle(request.GET);
      try {
        postWas = this.handle(request.POST);
      } catch (e) {
        if (e instanceof Exception && !(e instanceof StandardError)) throw e;
        postWas = null;
      }
      return (await rbProcCall(this.app, env)) as RackResponse;
    } finally {
      if (getWas != null) hashReplace(request!.GET, getWas);
      if (postWas != null) hashReplace(request!.POST, postWas);
    }
  }

  handle(hash: Params): Params {
    const was = { ...hash };
    hashReplace(hash, this.escape(hash) as Params);
    return was;
  }

  escape(object: unknown): unknown {
    if (isPlainHash(object)) return this.escapeHash(object);
    else if (Array.isArray(object)) return object.map((o) => this.escape(o));
    else if (typeof object === "string") return this.escapeString(object);
    else if (object instanceof Tempfile) return object;
    return null;
  }

  escapeHash(hash: Params): Params {
    hash = { ...hash };
    for (const [k, v] of Object.entries(hash)) hash[k] = this.escape(v);
    return hash;
  }

  escapeString(str: string): string {
    if (this._url) str = this._escaper.escapeUrl(str);
    if (this._html) str = this._escaper.escapeHtml(str);
    if (this._javascript) str = this._escaper.escapeJavascript(str);
    return str;
  }
}
