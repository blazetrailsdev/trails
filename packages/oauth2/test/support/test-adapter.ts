import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { URI, type Generic } from "@blazetrails/ruby-compat/uri";
import { Headers, NestedParamsEncoder, type Adapter } from "../../lib/connection.js";

export class NotFound extends StandardError {}

export interface StubEnv {
  method: string;
  url: Generic;
  requestHeaders: Headers;
  body: unknown;
  params: Record<string, unknown>;
}
type Result = [status: number, headers: Record<string, string>, body: unknown];
type Block = (env: StubEnv) => Result;
interface Stub {
  method: string;
  path: string;
  body: unknown;
  block: Block;
}

export class Stubs {
  readonly stack: Stub[] = [];

  add(method: string, path: string, block: Block): void;
  add(method: string, path: string, body: unknown, block: Block): void;
  add(method: string, path: string, body: unknown, block?: Block): void {
    if (block === undefined) [body, block] = [undefined, body as Block];
    this.stack.push({ method, path, body, block: block });
  }

  get(path: string, block: Block): void;
  get(path: string, body: unknown, block: Block): void;
  get(path: string, body: unknown, block?: Block): void {
    this.add("get", path, body, block!);
  }

  post(path: string, block: Block): void;
  post(path: string, body: unknown, block: Block): void;
  post(path: string, body: unknown, block?: Block): void {
    this.add("post", path, body, block!);
  }

  match(env: StubEnv): Stub {
    const stub = this.stack.find((stub) => {
      const [, host = null, path, query = null] = /^(https?:\/\/[^/]+)?([^?]*)(?:\?(.*))?$/.exec(
        stub.path,
      )!;
      const params = NestedParamsEncoder.decode(query) ?? {};
      return (
        stub.method === env.method &&
        (host == null || host === `${env.url.scheme}://${env.url.host}`) &&
        path === env.url.path &&
        Object.entries(params).every(([key, value]) => rbEqual(env.params[key], value)) &&
        (stub.body === undefined || rbEqual(stub.body, env.body))
      );
    });
    if (stub === undefined) throw new NotFound(`no stubbed request for ${env.method} ${env.url}`);
    return stub;
  }
}

export function testAdapter(block: (stub: Stubs) => void): Adapter {
  const stubs = new Stubs();
  block(stubs);
  return async (url, init) => {
    const uri = URI.parse(url);
    const env: StubEnv = {
      method: init.method.toLowerCase(),
      url: uri,
      requestHeaders: new Headers(init.headers),
      body: init.body ?? null,
      params: NestedParamsEncoder.decode(uri.query) ?? {},
    };
    const [status, headers, body] = stubs.match(env).block(env);
    return { status, headers: Object.entries(headers), arrayBuffer: async () => body };
  };
}

export const authHeader = (headers: Headers): string | null => headers.get("Authorization") ?? null;

export const isHash = (value: unknown): boolean => rbObjIsKindOf(value, Hash);
