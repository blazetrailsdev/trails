import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { HTTPInternalServerError, HTTPOK } from "@blazetrails/ruby-compat/net/http/responses";
import { vi, type MockInstance } from "vitest";

export function ssrResponse(body: string, status = 200): HTTPOK | HTTPInternalServerError {
  const klass = status >= 200 && status <= 299 ? HTTPOK : HTTPInternalServerError;
  const response = new klass("1.1", String(status), "");
  vi.spyOn(response, "body", "get").mockReturnValue(new TextEncoder().encode(body));
  return response;
}

export function stubSsrHttp(post: (...args: unknown[]) => unknown): MockInstance {
  return vi
    .spyOn(HTTP, "start")
    .mockImplementation(async (...args: unknown[]) =>
      (args.at(-1) as (http: unknown) => unknown)({ post }),
    );
}

export function stubSsrSuccess(body: unknown): MockInstance {
  return stubSsrHttp(() => ssrResponse(ActiveSupportJSON.encode(body)));
}
