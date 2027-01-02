import { Exception } from "@blazetrails/ruby-compat/exception";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { type Mock, vi } from "vitest";

type Http = InstanceType<typeof HTTP>;

export interface StubbedResponse {
  status?: 200 | 402 | 404 | 429 | 500 | 502 | 503;
  raise?: unknown;
  with?: { headers: Record<string, string>; body?: (body: unknown) => boolean };
  body?: string;
  headers?: Record<string, string>;
}

export class NetConnectNotAllowedError extends Exception {}

const RESPONSES = {
  200: () => new Net.HTTPOK("1.1", "200", "OK"),
  402: () => new Net.HTTPPaymentRequired("1.1", "402", "Payment Required"),
  404: () => new Net.HTTPNotFound("1.1", "404", "Not Found"),
  429: () => new Net.HTTPTooManyRequests("1.1", "429", "Too Many Requests"),
  500: () => new Net.HTTPInternalServerError("1.1", "500", "Internal Server Error"),
  502: () => new Net.HTTPBadGateway("1.1", "502", "Bad Gateway"),
  503: () => new Net.HTTPServiceUnavailable("1.1", "503", "Service Unavailable"),
};

type Recorder = (http: Http, req: Parameters<Http["request"]>[0]) => void;

const recorders = new WeakMap<Http["request"], Recorder>();

export function stubRequest(
  method: string,
  uri: string | RegExp,
  ...responses: [StubbedResponse, ...StubbedResponse[]]
): Mock<(headers: Record<string, string>, body: unknown) => void> {
  const stub = vi.fn<(headers: Record<string, string>, body: unknown) => void>();
  const current = HTTP.prototype.request;
  const request = vi.isMockFunction(current)
    ? (current.getMockImplementation() as typeof current)
    : current;
  let answered = 0;
  const nextResponse = () => responses[Math.min(answered, responses.length - 1)];

  const sentHeaders = (req: Parameters<Recorder>[1]) => {
    const sent: Record<string, string> = {};
    req.eachCapitalized((key, value) => (sent[key.toLowerCase()] = value));
    return sent;
  };
  const isMatch = (...[http, req]: Parameters<Recorder>): boolean => {
    const scheme = http.isUseSsl() ? "https" : "http";
    const requested = `${scheme}://${http.addrPort()}${req.path}`;
    if (method !== "ANY" && req.method !== method) return false;
    if (!(typeof uri === "string" ? requested === uri : uri.test(requested))) return false;
    const expected = nextResponse().with;
    if (!expected) return true;
    const sent = sentHeaders(req);
    return (
      Object.entries(expected.headers).every(([key, value]) => sent[key] === value) &&
      (expected.body?.(req.body) ?? true)
    );
  };
  const record: Recorder = (http, req) => {
    if (isMatch(http, req)) stub(sentHeaders(req), req.body);
    recorders.get(request)?.(http, req);
  };

  const respond: Http["request"] = async function (this: Http, req, ...args) {
    if (!isMatch(this, req)) return await request.call(this, req, ...args);
    record(this, req);
    const response = nextResponse();
    answered += 1;
    if (response.raise) throw response.raise;
    const result = RESPONSES[response.status ?? 200]();
    for (const [key, value] of Object.entries(response.headers ?? {})) result.set(key, value);
    return Object.assign(result, {
      _body: new TextEncoder().encode(response.body ?? ""),
      _read: true,
    });
  };
  recorders.set(respond, record);
  vi.spyOn(HTTP.prototype, "request").mockImplementation(respond);
  return stub;
}
