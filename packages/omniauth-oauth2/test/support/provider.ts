import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach } from "vitest";

export interface ProviderRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  form: Record<string, string>;
  headers: Record<string, string | undefined>;
}

export interface ProviderReply {
  status?: number;
  contentType?: string;
  body: string | object;
}

export type ProviderResponse = ProviderReply | ((request: ProviderRequest) => ProviderReply);

export interface Provider {
  site: string;
  tokenPath: string;
  token: ProviderResponse;
  authorization: string;
  userInfo: Record<string, ProviderResponse>;
  unauthenticated: Record<string, ProviderResponse>;
  requests: ProviderRequest[];
  requestsTo(path: string): ProviderRequest[];
  close(): Promise<void>;
}

export type ProviderOptions = Partial<
  Pick<Provider, "tokenPath" | "token" | "authorization" | "userInfo" | "unauthenticated">
>;

export function useProvider(options: ProviderOptions = {}): Provider {
  let server: Server;

  const defaults = () => ({
    tokenPath: "/oauth/token",
    token: { body: { access_token: "tok", token_type: "bearer" } },
    authorization: "Bearer tok",
    ...options,
    userInfo: { ...options.userInfo },
    unauthenticated: { ...options.unauthenticated },
    requests: [],
  });

  const provider: Provider = {
    site: "",
    ...defaults(),
    requestsTo: (path) => provider.requests.filter((request) => request.path === path),
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  const respond = (request: ProviderRequest): ProviderReply => {
    let response: ProviderResponse | undefined;
    if (request.path === provider.tokenPath) response = provider.token;
    else if (Object.hasOwn(provider.unauthenticated, request.path))
      response = provider.unauthenticated[request.path];
    else if (request.headers.authorization !== provider.authorization)
      return { status: 401, body: "" };
    else if (Object.hasOwn(provider.userInfo, request.path))
      response = provider.userInfo[request.path];
    if (response == null) return { status: 404, body: "" };
    return typeof response === "function" ? response(request) : response;
  };

  beforeEach(async () => {
    Object.assign(provider, defaults());
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += String(chunk)));
      req.on("end", () => {
        const url = new URL(req.url!, provider.site);
        const request = {
          method: req.method!,
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          form: Object.fromEntries(new URLSearchParams(body)),
          headers: req.headers as Record<string, string | undefined>,
        };
        provider.requests.push(request);
        const reply = respond(request);
        res.writeHead(reply.status ?? 200, {
          "Content-Type": reply.contentType ?? "application/json",
        });
        res.end(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    provider.site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    if (server.listening) await provider.close();
  });

  return provider;
}
