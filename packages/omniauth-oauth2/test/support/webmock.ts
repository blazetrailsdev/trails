import { afterEach, beforeEach, vi } from "vitest";

export interface RequestSignature {
  method: string;
  uri: URL;
  body: string;
  headers: Record<string, string>;
}

interface Reply {
  status?: number;
  body: string;
  headers: Record<string, string>;
}

interface RequestStub {
  method: string;
  url: string;
  body: Record<string, string>;
  reply: Reply;
}

const stubs: RequestStub[] = [];
const requestedSignatures: RequestSignature[] = [];

export function stubRequest(
  method: string,
  url: string,
  reply: Reply,
  body: Record<string, string> = {},
): void {
  stubs.unshift({ method, url, body, reply });
}

export function requests(path: string): RequestSignature[] {
  return requestedSignatures.filter((request) => request.uri.pathname === path);
}

export function resetRequests(): void {
  requestedSignatures.length = 0;
}

export function useWebMock(): void {
  beforeEach(() => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const request = {
        method: String(init!.method),
        uri: new URL(String(url)),
        body: String(init!.body ?? ""),
        headers: Object.fromEntries(
          Object.entries(init!.headers as Record<string, string>).map(([k, v]) => [
            k.toLowerCase(),
            v,
          ]),
        ),
      };
      requestedSignatures.push(request);
      const form = new URLSearchParams(request.body);
      const stub = stubs.find(
        (s) =>
          s.method === request.method &&
          s.url === String(url) &&
          Object.entries(s.body).every(([k, v]) => form.get(k) === v),
      );
      if (stub == null) throw new Error(`Real HTTP connections are disabled: ${String(url)}`);
      return new Response(stub.reply.body, stub.reply);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    stubs.length = 0;
    resetRequests();
  });
}
