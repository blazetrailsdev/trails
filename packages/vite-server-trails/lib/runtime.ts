import { StringIO } from "@blazetrails/ruby-compat/string-io";
import type { RackEnv, RackResponse, RackBody } from "@blazetrails/rack";

export { mountApplication, packageDirname } from "./mounted-files.js";

/** @noRailsEquivalent PERMANENT */
export function requestToRackEnv(request: Request, basePath = ""): RackEnv {
  const url = new URL(request.url);

  let pathInfo: string;
  try {
    pathInfo = decodeURI(url.pathname);
  } catch {
    pathInfo = url.pathname;
  }
  const normalizedBasePath = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
  let scriptName = "";
  if (
    normalizedBasePath &&
    (pathInfo === normalizedBasePath || pathInfo.startsWith(`${normalizedBasePath}/`))
  ) {
    scriptName = normalizedBasePath;
    pathInfo = pathInfo.slice(normalizedBasePath.length) || "/";
  }

  const serverPort = url.port || (url.protocol === "https:" ? "443" : "80");

  const env: RackEnv = {
    REQUEST_METHOD: request.method.toUpperCase(),
    PATH_INFO: pathInfo,
    QUERY_STRING: url.search ? url.search.slice(1) : "",
    SERVER_NAME: url.hostname,
    SERVER_PORT: serverPort,
    HTTP_HOST: url.host,
    SERVER_PROTOCOL: "HTTP/1.1",
    SCRIPT_NAME: scriptName,
    HTTPS: url.protocol === "https:" ? "on" : "off",
    "rack.url_scheme": url.protocol.replace(":", ""),
    "rack.input": new StringIO(new Uint8Array(0)),
    "rack.errors": new StringIO(),
  };

  request.headers.forEach((value, key) => {
    const normalized = key.toLowerCase();
    if (normalized === "content-type") {
      env["CONTENT_TYPE"] = value;
    } else if (normalized === "content-length") {
      env["CONTENT_LENGTH"] = value;
    } else {
      env[`HTTP_${key.toUpperCase().replace(/-/g, "_")}`] = value;
    }
  });

  return env;
}

/** @noRailsEquivalent PERMANENT */
export async function requestToRackEnvWithBody(request: Request, basePath = ""): Promise<RackEnv> {
  const env = requestToRackEnv(request, basePath);

  const method = request.method.toUpperCase();
  if (request.body && method !== "GET" && method !== "HEAD") {
    const buf = await request.arrayBuffer();
    env["rack.input"] = new StringIO(new Uint8Array(buf));
    if (!env["CONTENT_LENGTH"]) {
      env["CONTENT_LENGTH"] = String(buf.byteLength);
    }
  }

  return env;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/** @noRailsEquivalent PERMANENT */
export async function rackResponseToFetchResponse(rackResponse: RackResponse): Promise<Response> {
  const [status, headers, body] = rackResponse;

  try {
    const responseBody = NULL_BODY_STATUSES.has(status) ? null : await collectBody(body);

    const fetchHeaders = new Headers();
    for (const [name, value] of headers instanceof Map ? headers : Object.entries(headers)) {
      for (const v of Array.isArray(value) ? value : [value]) {
        if (v != null) fetchHeaders.append(name, String(v));
      }
    }
    return new Response(responseBody as BodyInit | null, { status, headers: fetchHeaders });
  } finally {
    const closable = body as { close?: () => unknown } | null;
    if (closable && typeof closable.close === "function") await closable.close();
  }
}

const encoder = new TextEncoder();

async function collectBody(body: RackBody): Promise<string | Uint8Array> {
  const textChunks: string[] = [];
  const binaryChunks: Uint8Array[] = [];
  let hasBinary = false;

  for await (const raw of body as AsyncIterable<unknown>) {
    const chunk = raw instanceof Uint8Array ? raw : String(raw);
    if (typeof chunk === "string") {
      if (hasBinary) {
        binaryChunks.push(encoder.encode(chunk));
      } else {
        textChunks.push(chunk);
      }
    } else {
      if (!hasBinary) {
        hasBinary = true;
        for (const t of textChunks) {
          binaryChunks.push(encoder.encode(t));
        }
        textChunks.length = 0;
      }
      binaryChunks.push(chunk);
    }
  }

  if (!hasBinary) return textChunks.join("");

  const totalLength = binaryChunks.reduce((n, c) => n + c.byteLength, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of binaryChunks) {
    result.set(c, offset);
    offset += c.byteLength;
  }
  return result;
}
