import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { type Mock, vi } from "vitest";

type Http = InstanceType<typeof HTTP>;

export interface StubbedResponse {
  status?: 200 | 404 | 500;
  body?: string;
  headers?: Record<string, string>;
}

const RESPONSES = {
  200: () => new Net.HTTPOK("1.1", "200", "OK"),
  404: () => new Net.HTTPNotFound("1.1", "404", "Not Found"),
  500: () => new Net.HTTPInternalServerError("1.1", "500", "Internal Server Error"),
};

export function stubRequest(
  method: string,
  uri: string,
  ...responses: [StubbedResponse, ...StubbedResponse[]]
): Mock<(headers: Record<string, string>) => void> {
  const stub = vi.fn<(headers: Record<string, string>) => void>();
  const current = HTTP.prototype.request;
  const request = vi.isMockFunction(current)
    ? (current.getMockImplementation() as typeof current)
    : current;
  vi.spyOn(HTTP.prototype, "request").mockImplementation(async function (this: Http, req, ...args) {
    const scheme = this.isUseSsl() ? "https" : "http";
    if (`${req.method} ${scheme}://${this.addrPort()}${req.path}` !== `${method} ${uri}`) {
      return await request.call(this, req, ...args);
    }
    const sent: Record<string, string> = {};
    req.eachCapitalized((key, value) => (sent[key.toLowerCase()] = value));
    stub(sent);
    const response = responses[Math.min(stub.mock.calls.length, responses.length) - 1];
    const result = RESPONSES[response.status ?? 200]();
    for (const [key, value] of Object.entries(response.headers ?? {})) result.set(key, value);
    return Object.assign(result, {
      _body: new TextEncoder().encode(response.body ?? ""),
      _read: true,
    });
  });
  return stub;
}
