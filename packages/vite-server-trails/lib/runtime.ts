import {
  fsAdapterConfig,
  getFs,
  getPath,
  registerFsAdapter,
  type FsAdapter,
  type FsDirent,
  type FsStatResult,
} from "@blazetrails/ruby-compat/fs-adapter";
import type { RackEnv, RackResponse, RackBody } from "@blazetrails/rack";

const entries = new Map<string, Set<string> | null>();

/** @noRailsEquivalent PERMANENT */
export function mountApplication(dir: string | undefined, files: readonly string[]): void {
  if (entries.size === 0) mountAdapter();
  const path = getPath();
  const root = dir ?? getFs().cwd();
  if (!entries.get(root)) entries.set(root, new Set());
  for (const file of files) {
    const full = path.join(root, file.replace(/\/$/, ""));
    if (!entries.get(full)) entries.set(full, file.endsWith("/") ? new Set() : null);
    for (let child = full; child !== root; child = path.dirname(child)) {
      const parent = path.dirname(child);
      if (parent === child) break;
      if (!entries.get(parent)) entries.set(parent, new Set());
      entries.get(parent)!.add(path.basename(child));
    }
  }
}

/** @noRailsEquivalent PERMANENT */
export function packageDirname(dir: string | undefined, root: string, rel: string): string {
  mountApplication(dir, [`${root}/package.json`, `${rel}/`]);
  return getPath().join(dir ?? getFs().cwd(), rel);
}

/** @noRailsEquivalent PERMANENT */
function mountAdapter(): void {
  const base = getFs();
  const path = getPath();
  const find = (file: string) => entries.get(path.resolve(file));
  const stat = (children: Set<string> | null): FsStatResult => ({
    isDirectory: () => children !== null,
    isFile: () => children === null,
    isExecutable: () => children !== null,
    isReadable: () => true,
    size: 0,
    atime: new Date(0),
    mtime: new Date(0),
    mode: children === null ? 0o100444 : 0o40555,
    uid: 0,
    gid: 0,
  });
  const list = (file: string, children: Set<string>) => [
    ...new Set([...(base.existsSync(file) ? base.readdirSync(file) : []), ...children]),
  ];
  const statWith = (real: (file: string) => FsStatResult) => (file: string) => {
    const found = find(file);
    return found === undefined ? real(file) : stat(found);
  };
  const statSync = statWith((file) => base.statSync(file));
  const lstatSync = statWith((file) => base.lstatSync(file));
  const existsSync = (file: string) => find(file) !== undefined || base.existsSync(file);
  const realpathSync = (file: string) =>
    find(file) === undefined ? (base.realpathSync?.(file) ?? file) : path.resolve(file);
  function readdirSync(file: string): string[];
  function readdirSync(file: string, options: { withFileTypes: true }): FsDirent[];
  function readdirSync(file: string, options?: { withFileTypes: true }): string[] | FsDirent[] {
    const children = find(file);
    if (!children) return options ? base.readdirSync(file, options) : base.readdirSync(file);
    const names = list(file, children);
    if (!options) return names;
    return names.map((name) => {
      const found = statSync(path.join(file, name));
      return { name, isDirectory: () => found.isDirectory(), isFile: () => found.isFile() };
    });
  }
  const fs: FsAdapter = {
    ...base,
    existsSync,
    statSync,
    lstatSync,
    realpathSync,
    readdirSync,
    exists: async (file) => existsSync(file),
    stat: async (file) => statSync(file),
    lstat: async (file) => lstatSync(file),
    realpath: async (file) => realpathSync(file),
    readdir: async (file) => readdirSync(file),
  };
  registerFsAdapter("trails-bundle", fs, path);
  fsAdapterConfig.adapter = "trails-bundle";
}

class StringIO {
  private _data: string;
  constructor(data = "") {
    this._data = data;
  }
  read(): string {
    return this._data;
  }
  write(s: string): void {
    this._data += s;
  }
  string(): string {
    return this._data;
  }
  get size(): number {
    return new TextEncoder().encode(this._data).byteLength;
  }
}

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
    "rack.input": new StringIO(),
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
    const body = new TextDecoder().decode(buf);
    env["rack.input"] = new StringIO(body);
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
