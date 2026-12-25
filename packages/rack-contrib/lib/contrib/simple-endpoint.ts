import {
  Rack,
  Request,
  Response,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { flatten } from "@blazetrails/ruby-compat/array";
import type { MatchData } from "@blazetrails/ruby-compat/match-data";
import { isPlainHash, rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbRegMatchM } from "@blazetrails/ruby-compat/string/sub";

type Path = string | RegExp;
type Verbs = string | string[];
type EndpointBlock = (req: Request, res: Response, match: MatchData | null) => unknown;

export class SimpleEndpoint {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _path: Path;
  /** @internal */
  private _verbs: string[];
  /** @internal */
  private _block: EndpointBlock;

  constructor(
    app: RackApp,
    arg: Path | Record<string, Verbs> | Map<Path, Verbs>,
    block: EndpointBlock,
  ) {
    this._app = app;
    this._path = this.extractPath(arg);
    this._verbs = this.extractVerbs(arg);
    this._block = block;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const match = this.matchPath(env["PATH_INFO"]);
    if (match && this.isValidMethod(env["REQUEST_METHOD"] as string)) {
      const [req, res] = [new Request(env), new Response()];
      const body = await this._block(req, res, match === true ? null : match);
      if (body === ":pass") return (await rbProcCall(this._app, env)) as RackResponse;
      res.write(body as string);
      return res.finish();
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  protected extractPath(arg: Path | Record<string, Verbs> | Map<Path, Verbs>): Path {
    if (arg instanceof Map) return arg.keys().next().value!;
    return isPlainHash(arg) ? Object.keys(arg)[0] : arg;
  }

  /** @internal */
  protected extractVerbs(arg: Path | Record<string, Verbs> | Map<Path, Verbs>): string[] {
    if (!(arg instanceof Map || isPlainHash(arg))) return [];
    const [verbs] = arg instanceof Map ? arg.values() : Object.values(arg);
    return flatten([verbs]).map((verb) => String(verb).toUpperCase());
  }

  /** @internal */
  protected matchPath(path: unknown): MatchData | boolean | null {
    return this._path instanceof RegExp
      ? rbRegMatchM(this._path, rbObjAsString(path))
      : this._path === rbObjAsString(path);
  }

  /** @internal */
  protected isValidMethod(method: string): boolean {
    return this._verbs.length === 0 || this._verbs.includes(method);
  }
}

Rack.SimpleEndpoint = SimpleEndpoint;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    SimpleEndpoint?: typeof SimpleEndpoint;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => SimpleEndpoint, null, "Rack::SimpleEndpoint"]]);
