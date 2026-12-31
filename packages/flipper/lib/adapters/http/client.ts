import "../../constants.http-client.generated.js";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { getChildProcess } from "@blazetrails/ruby-compat/child-process-adapter";
import { File } from "@blazetrails/ruby-compat/file";
import { fetch } from "@blazetrails/ruby-compat/hash";
import type { HttpDebugOutput } from "@blazetrails/ruby-compat/http-adapter";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbInspect, rbObjAsString, rbObjId, TopLevel } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { Process } from "@blazetrails/ruby-compat/process";
import {
  env as ENV,
  getProcessAdapter,
  runtime,
  runtimeVersion,
} from "@blazetrails/ruby-compat/process-adapter";
import { RUBY_PLATFORM } from "@blazetrails/ruby-compat/ruby-platform";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Socket } from "@blazetrails/ruby-compat/socket";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Generic as URIGeneric, type HTTP as URIHTTP } from "@blazetrails/ruby-compat/uri";
import { kernelURI } from "@blazetrails/ruby-compat/uri/common";
import { VERSION } from "../../version.js";
import { RedactedDebugOutput } from "./redacted-debug-output.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;
type HTTPMethod = typeof HTTP.Get | typeof HTTP.Post | typeof HTTP.Delete;
type Body = string | Uint8Array | null;
type Frameworks = Partial<Record<string, { VERSION: string; version(): string }>>;
export type ClientOptions = {
  url: string | URIHTTP;
  headers?: Record<string, string> | null;
  basicAuthUsername?: string | null;
  basicAuthPassword?: string | null;
  readTimeout?: number | null;
  openTimeout?: number | null;
  writeTimeout?: number | null;
  maxRetries?: number | null;
  debugOutput?: HttpDebugOutput | null;
};
type RequestOptions = { headers?: Record<string, string>; body?: Body };

const POST_SYNC = `
const fs = require("fs");
const { url, headers, body } = JSON.parse(fs.readFileSync(0, "utf8"));
fetch(url, {
  method: "POST",
  headers,
  body: Buffer.from(body, "base64"),
  redirect: "manual",
}).then(async (response) => {
  await response.arrayBuffer();
  fs.writeSync(1, "\\n" + JSON.stringify([String(response.status), response.statusText]) + "\\n");
  require("process").exit();
}).catch(({ message, cause }) => {
  fs.writeSync(2, [message, cause?.code, cause?.message].filter(Boolean).join(": "));
  require("process").exit(1);
});
`;

export class Client {
  static readonly DEFAULT_HEADERS: Readonly<Record<string, string>> = Object.freeze({
    "content-type": "application/json",
    accept: "application/json",
    "user-agent": `Flipper HTTP Adapter v${VERSION}`,
  });
  static readonly HTTPS_SCHEME = "https";
  static readonly CLIENT_FRAMEWORKS: Readonly<Record<string, () => string | undefined>> = {
    trails: () => (TopLevel as Frameworks).Trails?.version(),
    sinatra: () => (TopLevel as Frameworks).Sinatra?.VERSION,
    hanami: () => (TopLevel as Frameworks).Hanami?.VERSION,
    sidekiq: () => (TopLevel as Frameworks).Sidekiq?.VERSION,
    good_job: () => (TopLevel as Frameworks).GoodJob?.VERSION,
  };
  readonly uri: URIHTTP;
  readonly headers: Record<string, string>;
  readonly basicAuthUsername: string | null;
  readonly basicAuthPassword: string | null;
  readonly readTimeout: number | null;
  readonly openTimeout: number | null;
  readonly writeTimeout: number | null;
  readonly maxRetries: number | null;
  readonly debugOutput: HttpDebugOutput | null;

  constructor(options: ClientOptions = {} as ClientOptions) {
    this.uri = rbObjDup(
      kernelURI(fetch("url" in options ? { ":url": options.url } : {}, ":url")),
    ) as URIHTTP;
    this.uri.path = this.uri.path!.replace(/\/+$/, "");
    this.basicAuthUsername = options.basicAuthUsername ?? null;
    this.basicAuthPassword = options.basicAuthPassword ?? null;
    this.readTimeout = options.readTimeout ?? null;
    this.openTimeout = options.openTimeout ?? null;
    this.writeTimeout = options.writeTimeout ?? null;
    this.maxRetries = "maxRetries" in options ? (options.maxRetries ?? null) : 0;
    this.debugOutput = options.debugOutput ?? null;

    this.headers = {};
    for (const [key, value] of Object.entries(Client.DEFAULT_HEADERS)) this.addHeader(key, value);
    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) this.addHeader(key, value);
    }
  }

  addHeader(key: string, value: string): void {
    this.headers[this.normalizeHeaderKey(key)] = value;
  }

  async get(path: string, options: RequestOptions = {}): Promise<HTTPResponse> {
    const headers = { ...this.headers };

    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        headers[this.normalizeHeaderKey(key)] = value;
      }
    }

    return await this.perform(HTTP.Get, path, headers);
  }

  async post(path: string, body: Body = null): Promise<HTTPResponse> {
    return await this.perform(HTTP.Post, path, this.headers, { body });
  }

  /** @noRailsEquivalent PERMANENT */
  postSync(path: string, body: Uint8Array, timeout: number): HTTPResponse {
    const execPath = getProcessAdapter().execPath?.() ?? "";
    if (!/^(node|nodejs|bun)[\d.-]*(\.exe)?$/i.test(File.basename(execPath))) {
      throw new RuntimeError(`can't post at exit: ${rbInspect(execPath)} is not node or bun`);
    }
    const uri = this.uriForPath(path);
    const request = this.buildRequest(HTTP.Post, uri, this.headers, {});
    const headers: Record<string, string> = {};
    request.eachCapitalized((key, value) => (headers[key] = value));
    const env = Object.fromEntries(
      Object.entries(ENV).filter(([key]) => !/^(https?|all|no)_proxy$/i.test(key)),
    );
    const proxy = ENV.http_proxy || ("REQUEST_METHOD" in ENV ? ENV.CGI_HTTP_PROXY : ENV.HTTP_PROXY);
    const noProxy = ENV.no_proxy || ENV.NO_PROXY || "";
    const host = uri.hostname!;
    const addr = /^[\d.]+$|:/.test(host) ? host : null;
    if (
      proxy &&
      !/^(localhost$|127\.|::1$)/i.test(host) &&
      URIGeneric.isUseProxy(host, addr, uri.port, noProxy)
    ) {
      Object.assign(env, { http_proxy: proxy, https_proxy: proxy, NODE_USE_ENV_PROXY: "1" });
    }
    const { status, stdout, stderr, error } = getChildProcess().spawnSync(
      execPath,
      ["-e", POST_SYNC],
      {
        input: JSON.stringify({
          url: `${uri.scheme}://${uri.host}:${uri.port}${uri.requestUri()}`,
          headers,
          body: Base64.strictEncode64(body),
        }),
        env,
        timeout: Math.ceil(timeout * 1000),
      },
    );
    if (error) throw error;
    const result = /^\["\d+",".*"\]$/m.exec(stdout);
    if (status !== 0 || !result) throw new RuntimeError(stderr);
    const [code, message] = JSON.parse(result[0]) as [string, string];
    return new Net.HTTPResponse("1.1", code, message);
  }

  async delete(path: string, body: Body = null): Promise<HTTPResponse> {
    return await this.perform(HTTP.Delete, path, this.headers, { body });
  }

  /** @internal */
  private async perform(
    httpMethod: HTTPMethod,
    path: string,
    headers: Record<string, string> = {},
    options: RequestOptions = {},
  ): Promise<HTTPResponse> {
    const uri = this.uriForPath(path);
    const http = this.buildHttp(uri);
    const request = this.buildRequest(httpMethod, uri, headers, options);
    return await http.request(request);
  }

  /** @internal */
  private uriForPath(path: string): URIHTTP {
    const uri = rbObjDup(this.uri);
    const pathUri = kernelURI(path);
    uri.path += pathUri.path!;
    if (pathUri.query != null) {
      uri.query = [uri.query, pathUri.query].filter((query) => query != null).join("&");
    }
    return uri;
  }

  /** @internal */
  private buildHttp(uri: URIHTTP): InstanceType<typeof HTTP> {
    const http = new HTTP(uri.host!, uri.port);
    if (this.readTimeout != null) http.readTimeout = this.readTimeout;
    if (this.openTimeout != null) http.openTimeout = this.openTimeout;
    if (this.maxRetries != null) http.maxRetries = this.maxRetries;
    if (this.writeTimeout != null) http.writeTimeout = this.writeTimeout;
    if (this.debugOutput != null) http.setDebugOutput(RedactedDebugOutput.wrap(this.debugOutput));

    if (uri.scheme === Client.HTTPS_SCHEME) {
      http.useSsl = true;
      http.verifyMode = OpenSSL.SSL.VERIFY_PEER;
    }

    return http;
  }

  /** @internal */
  private buildRequest(
    httpMethod: HTTPMethod,
    uri: URIHTTP,
    headers: Record<string, string>,
    options: RequestOptions,
  ): InstanceType<HTTPMethod> {
    const requestHeaders = {
      "client-language": "typescript",
      "client-language-version": runtimeVersion(),
      "client-platform": RUBY_PLATFORM(),
      "client-engine": runtime(),
      "client-pid": rbObjAsString(Process.pid),
      "client-thread": rbObjAsString(rbObjId(Thread.current())),
      "client-hostname": Socket.gethostname(),
      ...headers,
    };

    const body = options.body;
    const request = new httpMethod(uri.requestUri()!);
    request.initializeHttpHeader(requestHeaders);

    for (const [framework, version] of Object.entries(this.clientFrameworks())) {
      request.addField("client-framework", [framework, version].join("="));
    }

    if (body != null) request.body = body;

    if (this.basicAuthUsername != null && this.basicAuthPassword != null) {
      request.basicAuth(this.basicAuthUsername, this.basicAuthPassword);
    }

    return request;
  }

  /** @internal */
  private clientFrameworks(): Record<string, string> {
    return Object.fromEntries(
      Object.entries(Client.CLIENT_FRAMEWORKS)
        .map(([framework, detect]): [string, string | undefined] => {
          try {
            return [framework, detect()];
          } catch {
            return [framework, undefined];
          }
        })
        .filter((entry): entry is [string, string] => entry[1] != null),
    );
  }

  /** @internal */
  private normalizeHeaderKey(key: string): string {
    return key.toLowerCase().replaceAll("_", "-");
  }
}
