import { SocketError } from "@blazetrails/ruby-compat/socket";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { allowInsecureRequests } from "oauth4webapi";
import { Exception } from "./exception.js";

const TIMEOUT = 60_000;

const TIMEOUT_CODES = new Set([
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const CONNECTION_CODES =
  /^(?:EAI_|ENOTFOUND$|ECONN|EHOST|ENET|EADDRNOTAVAIL$|EPIPE$|UND_ERR_SOCKET$)/;

/** @noRailsEquivalent PERMANENT */
export interface RequestOptions {
  [allowInsecureRequests]: true;
  signal: AbortSignal;
}

/** @noRailsEquivalent PERMANENT */
export interface HttpResponse {
  status: number;
  body: unknown;
}

function wrapTransportError(e: unknown): unknown {
  if (!(e instanceof globalThis.Error)) return e;
  const cause = e.cause as { code?: string; name?: string } | undefined;
  const code = cause?.code ?? "";
  if (e.name === "TimeoutError" || cause?.name === "TimeoutError" || TIMEOUT_CODES.has(code)) {
    return new Timeout.Error("the provider did not answer in time");
  }
  if (CONNECTION_CODES.test(code)) {
    return new SocketError(`failed to connect to the provider (${code})`);
  }
  return e;
}

/** @noRailsEquivalent PERMANENT */
export async function request(
  send: (options: RequestOptions) => Promise<Response>,
): Promise<HttpResponse> {
  try {
    const response = await send({
      [allowInsecureRequests]: true,
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = await response.text();
    const type = (response.headers.get("content-type") ?? "").split(";", 1)[0].trim();
    let body: unknown = text;
    if (/\bjson$/i.test(type)) {
      try {
        body = JSON.parse(text);
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
      }
    }
    return { status: response.status, body };
  } catch (e) {
    throw wrapTransportError(e);
  }
}

/** @noRailsEquivalent PERMANENT */
export const httpClient = {
  async get(url: string): Promise<HttpResponse> {
    if (!URL.canParse(url)) throw new Exception(`"${url}" is not an absolute URL`);
    return await request(({ signal }) =>
      fetch(url, {
        method: "GET",
        headers: { accept: "application/json" },
        redirect: "manual",
        signal,
      }),
    );
  },
};
