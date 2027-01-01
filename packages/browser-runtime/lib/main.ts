import { Temporal } from "@js-temporal/polyfill";
import { Buffer } from "buffer";
import { TAB_PORT_HEADER, refuseUpgrade, seatPort } from "./websocket-driver.ts";
import type { App } from "./sqlite-worker.ts";
import { FAILED_IMPORT } from "./failed-import.ts";
import { installRegExpModifiers } from "./regexp-modifiers.ts";

document.documentElement.dataset.started = "";
if (!("Temporal" in globalThis)) Object.assign(globalThis, { Temporal });
if (!("Buffer" in globalThis)) Object.assign(globalThis, { Buffer });
installRegExpModifiers();

const query = new URLSearchParams(location.search);
const session = query.get("session") ?? "0";
const tab = query.get("tab") ?? "0";
const previewPath = `${import.meta.env.BASE_URL}preview/${tab}`;
const moduleBase = `${import.meta.env.BASE_URL}rt/${tab}/${session}/vfs/`;
const pkgBase = `${import.meta.env.BASE_URL}rt/${tab}/${session}/pkg/`;

type SwRequest =
  | {
      type: "sw:request";
      method: string;
      url: string;
      headers: [string, string][];
      body: ArrayBuffer | null;
      guest?: string;
    }
  | { type: "sw:socket"; url: string; protocols: string[]; guest?: string };

const waiting: [SwRequest, MessagePort][] = [];
let answer: ((request: SwRequest, port: MessagePort) => void) | null = null;
navigator.serviceWorker.addEventListener("message", (event) => {
  if (event.data?.type !== "sw:request" && event.data?.type !== "sw:socket") return;
  if (answer) answer(event.data as SwRequest, event.ports[0]);
  else waiting.push([event.data as SwRequest, event.ports[0]]);
});
navigator.serviceWorker.startMessages();
addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== location.origin || event.source !== parent) return;
  if (event.data?.type !== "host:request" && event.data?.type !== "host:socket") return;
  const request = {
    ...event.data,
    type: event.data.type === "host:socket" ? "sw:socket" : "sw:request",
  } as SwRequest;
  if (answer) answer(request, event.ports[0]);
  else waiting.push([request, event.ports[0]]);
});

type HostMessage = {
  type: "host:image";
  app: string;
  tmp?: Record<string, string | Uint8Array>;
  starters: Record<string, string>;
  legacy?: import("./sqlite-worker.ts").Legacy;
  db?: Uint8Array | null;
  reset?: boolean;
  owner?: boolean;
  cookies?: Record<string, string>;
};

function post(message: Record<string, unknown>, transfer: Transferable[] = []): void {
  parent.postMessage(message, location.origin, transfer);
}

const FRAMEWORK_TRACE = "\n\u0000framework\n";

function describe(e: Error): string {
  const head = `${e.name}: ${e.message}`;
  if (!e.stack) return head;
  const stack = e.stack.includes(e.message) ? e.stack : `${head}\n${e.stack}`;
  const app: string[] = [];
  const framework: string[] = [];
  const base = new URL(moduleBase, location.href).href;
  for (const line of stack.split("\n")) {
    const frame = /^\s+at |@/.test(line) && /:\d+:\d+\)?$/.test(line);
    if (!frame || line.includes(base)) app.push(line.replaceAll(base, "/"));
    else framework.push(line);
  }
  return framework.length ? `${app.join("\n")}${FRAMEWORK_TRACE}${framework.join("\n")}` : stack;
}

function format(args: unknown[]): string {
  return args
    .map((a) => {
      if (typeof a === "string") return a;
      if (a instanceof Error) return describe(a);
      try {
        return JSON.stringify(a);
      } catch {
        return String(a);
      }
    })
    .join(" ");
}

for (const level of ["log", "info", "warn", "error", "debug"] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    original(...args);
    post({ type: "console", level, text: format(args) });
  };
}
addEventListener("error", (e) =>
  post({ type: "console", level: "error", text: format([e.error ?? e.message]) }),
);
addEventListener("unhandledrejection", (e) =>
  post({ type: "console", level: "error", text: format(["Unhandled rejection:", e.reason]) }),
);

const status = (text: string) => post({ type: "status", text });

async function intercepted(): Promise<boolean> {
  const response = await fetch(`${import.meta.env.BASE_URL}sw-ping`, { cache: "no-store" }).catch(
    () => null,
  );
  return response?.headers.get("x-trails-sw") === "1";
}

let claiming = true;
const claimed = (async () => {
  while (claiming && !(await intercepted())) {
    const registration = await navigator.serviceWorker.ready;
    registration.active?.postMessage({ type: "sw:claim" });
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
})();
await Promise.race([claimed, new Promise((resolve) => setTimeout(resolve, 2000))]);
claiming = false;

const files = await new Promise<HostMessage>((resolve) => {
  addEventListener("message", function listen(event: MessageEvent) {
    if (event.origin !== location.origin || event.data?.type !== "host:image") return;
    removeEventListener("message", listen);
    resolve(event.data as HostMessage);
  });
  post({ type: "runtime:waiting", isolated: crossOriginIsolated });
});

let refusedModule = false;

function bootFailed(e: unknown): void {
  console.error("Boot failed:", e);
  post({
    type: "boot-failed",
    text: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
    dropped: !refusedModule && e instanceof TypeError && FAILED_IMPORT.test(e.message),
  });
}

function load<T>(promise: Promise<T>): Promise<T> {
  return promise.catch((e: unknown) => {
    bootFailed(e);
    throw e;
  });
}

status("Loading SQLite…");
const { appsClient, openSqlite } = await load(import("./expo-sqlite-opfs.ts"));
const image = await load(import("./app-image.ts"));
const starter = image.starterUrl(
  files.app,
  new URL(import.meta.env.BASE_URL, location.href).href,
  files.starters,
);
const { sqlite, storage } = await load(
  openSqlite(
    files.app,
    starter,
    files.owner ?? true,
    files.db ?? null,
    files.starters,
    files.legacy,
  ),
);
post({ type: "storage", storage });
if (files.legacy && storage === "opfs") post({ type: "legacy-moved" });
(globalThis as { __expoSqlite?: unknown }).__expoSqlite = {
  ...sqlite,
  async openDatabaseAsync(name: string) {
    vfs.write(name, "", false);
    return sqlite.openDatabaseAsync(name);
  },
};
const imageDb = await sqlite.openDatabaseAsync("browser.db");
if (starter === null && !files.legacy && storage === "memory") {
  await load(Promise.reject(new Error(`there is no app named ${files.app}`)));
}
if (starter === null) await load(image.createImage(imageDb));
await load(image.checkImage(imageDb));

const { VirtualFs, moduleFile } = await load(import("./vfs.ts"));
const vfs = new VirtualFs();
await load(image.readImage(imageDb, vfs));
const appPaths = new Set(Object.keys(vfs.files()));
if (files.reset) {
  await load(image.dropAppTables(imageDb));
  await load(image.setSeedPending(imageDb));
  await load(image.freshen(imageDb));
}
const seedPending = await load(image.isSeedPending(imageDb));
if (seedPending) await load(image.clearForSeed(imageDb));
let writing: Promise<void> = Promise.resolve();
const logOffsets = new Map<string, number>();
vfs.onWrite = (path) => {
  if (image.persisted(path)) {
    if (vfs.get(path)?.kind === "file") appPaths.add(path);
    else for (const p of appPaths) if (p === path || p.startsWith(`${path}/`)) appPaths.delete(p);
    writing = writing
      .then(() => image.writeBack(imageDb, vfs, path))
      .catch((e: unknown) => console.error(`Could not save ${path} to the app image:`, e));
  }
  if (path.startsWith("/tmp/") && vfs.get(path)?.kind !== "dir") {
    const entry = vfs.get(path);
    const data = entry?.kind === "file" ? entry.data : null;
    post({ type: "tmp", path, data: data instanceof Uint8Array ? image.text(data) : data });
  }
  if (!path.startsWith("/log/") || !path.endsWith(".log")) return;
  const text = vfs.get(path) ? vfs.readText(path) : "";
  const from = logOffsets.get(path) ?? 0;
  logOffsets.set(path, text.length);
  const added = text.slice(from).replace(/\n$/, "");
  if (added) post({ type: "console", level: "log", text: added });
};
for (const [path, data] of Object.entries(files.tmp ?? {})) vfs.write(path, data, false);
if (storage === "memory" && files.legacy?.files) {
  for (const path of [...appPaths]) {
    const entry = vfs.get(path);
    if (entry?.kind === "file" && typeof entry.data === "string" && !(path in files.legacy.files))
      vfs.remove(path);
  }
  for (const [path, text] of Object.entries(files.legacy.files)) {
    if (!vfs.get(path) || vfs.readText(path) !== text) vfs.write(path, text);
  }
}
const { default: starters } = await load(import("virtual:trails-starters"));
const askApps =
  "apps" in sqlite ? sqlite.apps : storage === "memory" ? null : appsClient(files.starters);
const apps = await Promise.resolve(askApps?.({ op: "apps" }) ?? []).catch((e: unknown) => {
  console.warn("This tab could not read the list of apps:", e);
  return [];
});
const starterName = image.starterOf(files.app, apps as App[], Object.keys(starters));
const starterFiles = await load(starters[starterName]());
const opened = (await load(
  imageDb.getFirstAsync("SELECT value FROM trails_meta WHERE key = 'open'"),
)) as { value: string } | null;

function appFiles(): Record<string, string> {
  const mirror: Record<string, string> = {};
  for (const path of [...appPaths].sort()) {
    const entry = vfs.get(path);
    if (entry?.kind === "file" && typeof entry.data === "string") mirror[path] = entry.data;
  }
  return mirror;
}
const { FRAMEWORK_ROOT, SEAT_FRAMEWORK_DIR, SEAT_FRAMEWORK_FILE } = await load(
  import("./package-names.ts"),
);
Object.assign(globalThis, {
  [SEAT_FRAMEWORK_DIR]: (dirname: string) => {
    const pkg = dirname.slice(FRAMEWORK_ROOT.length + 1).split("/")[0];
    vfs.write(`${FRAMEWORK_ROOT}/${pkg}/package.json`, "{}", false);
    vfs.mkdirp(dirname);
    return dirname;
  },
  [SEAT_FRAMEWORK_FILE]: (path: string, data: string) => vfs.write(path, data, false),
});
const host = await load(import("./host.ts"));
host.installHost(
  vfs,
  moduleBase,
  (level, text) => post({ type: "console", level, text }),
  previewPath,
);
(await load(import("./crypto.ts"))).installCrypto();

status("Loading trails…");
const { consoleLine, packageShim, syntaxErrors, transpile } = await load(import("./modules.ts"));
await load(import("@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js"));
const { installTemplateCompiler } = await load(import("./template-compiler.ts"));
const { templateProblems } = await load(import("./template-problems.ts"));
installTemplateCompiler();
const { ActionDispatch, Mapper } = await load(import("@blazetrails/actionpack"));
const { rbFRequire } = await load(import("@blazetrails/ruby-compat/load"));
/** @inventedArm rbFRequire — PERMANENT */
await load(rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_view"));
const { DebugView } = ActionDispatch;
const rescues = import.meta.glob(
  "../../actionpack/lib/action-dispatch/middleware/templates/**/*.tse",
  { query: "?raw", import: "default", eager: true },
);
for (const [p, source] of Object.entries(rescues)) {
  const relative = p.slice(p.indexOf("/templates/") + "/templates/".length);
  vfs.write(`${DebugView.RESCUES_TEMPLATE_PATHS[0]}/${relative}`, source as string, false);
}
const info = import.meta.glob("../../trailties/lib/templates/**/*.tse", {
  query: "?raw",
  import: "default",
  eager: true,
});
for (const [p, source] of Object.entries(info)) {
  const relative = p.slice(p.indexOf("/templates/"));
  vfs.write(`${FRAMEWORK_ROOT}/trailties/dist${relative}`, source as string, false);
}
vfs.write(
  `${FRAMEWORK_ROOT}/vite-assets/default.vite.json`,
  (await load(import("../../vite-assets/default.vite.json?raw"))).default,
  false,
);
let Trails: unknown = null;
const { engineModule, enginePath, seatEngines } = await load(import("./engines.ts"));
seatEngines(vfs, starterFiles, () => {
  const application = (Trails as typeof import("@blazetrails/trailties").Trails | null)
    ?.application;
  return application?.config.i18n.availableLocales;
});
const reloadedPackage = (name: string) => {
  const path = enginePath(starterFiles, starterFiles.packages[name]);
  const generation = path === null ? undefined : host.generationOf?.(path);
  return generation === undefined ? null : `${moduleBase}${path!.slice(1)}?zeitwerk=${generation}`;
};
const { rackEnv, rackResult } = await load(import("./rack-bridge.ts"));
const { generate, generatorModule, generators } = await load(import("./generate.ts"));

const { CookieJar } = await load(import("./cookie-jar.ts"));
const cookies = new CookieJar(files.cookies ?? {});
const guestJars = new Map<string, InstanceType<typeof CookieJar>>();
const guestJar = (guest: string) =>
  guestJars.get(guest) ?? guestJars.set(guest, new CookieJar({})).get(guest)!;
let guestAccounts: [string, string][] = [];
const settledGuests = new Set<string>();
const guestFailures = new Map<string, number>();
const GUEST_SIGN_IN_TRIES = 3;

const { getAsyncContext } = await load(import("@blazetrails/ruby-compat/async-context-adapter"));
const asyncContext = getAsyncContext();
const { MESSAGES, messageFile, messageResponse } = await load(import("./messages.ts"));
const { onOpen } = await load(import("./shims/open.ts"));
onOpen((path) => {
  const file = messageFile(vfs, path);
  if (file === null) throw new Error(`a playground tab opens only files under ${MESSAGES}`);
  const { title } = new DOMParser().parseFromString(vfs.readText(file), "text/html");
  post({ type: "open", path: file, subject: title, shared: guestJars.size > 0 });
});
let serialize: Promise<unknown> = Promise.resolve();
function serially<T>(fn: () => Promise<T>, keep = true): Promise<T> {
  const task = async () => {
    try {
      return await (asyncContext.turn ? asyncContext.turn(undefined, fn) : fn());
    } finally {
      await writing;
      if (storage === "memory" && keep) {
        try {
          const bytes = await sqlite.exportDatabase("browser.db");
          if (bytes) post({ type: "db", bytes }, [bytes.buffer]);
        } catch (e) {
          console.error("Could not keep the in-memory database:", e);
        }
      }
    }
  };
  const run = serialize.then(task, task);
  serialize = run;
  return run;
}

type HostRequest =
  | { type: "host:eval"; id: number; code: string }
  | { type: "host:tables"; id: number }
  | { type: "host:rows"; id: number; table: string }
  | { type: "host:generate"; id: number; args: string[] }
  | { type: "host:generators"; id: number }
  | { type: "host:write"; id: number; files: Record<string, string | null> }
  | { type: "host:apps"; id: number; request?: import("./sqlite-worker.ts").Request };

addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== location.origin || event.source !== parent) return;
  const request = event.data as HostRequest;
  const reply = (body: Record<string, unknown>) => post({ type: "reply", id: request.id, ...body });
  const fail = (e: unknown) =>
    reply({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
  const turnsBefore = app || bootError ? Promise.allSettled([serialize]) : Promise.resolve();
  if (request.type === "host:write") {
    const apply = () => {
      for (const [path, text] of Object.entries(request.files)) {
        if (text !== null) vfs.write(path, text);
        else if (vfs.get(path)) vfs.remove(path, true);
      }
      return writing;
    };
    turnsBefore.then(apply).then(() => reply({ files: appFiles() }), fail);
  } else if (request.type === "host:apps") {
    const list = request.request ?? { op: "apps" };
    if (askApps)
      (list.op === "apps" ? writing : turnsBefore.then(() => writing))
        .then(() => askApps(list))
        .then((value) => reply({ value }), fail);
    else if (list.op === "apps") {
      const ids = new Set([...Object.keys(files.starters), files.app]);
      reply({
        value: [...ids].map((id) => ({
          id,
          name: Object.hasOwn(files.starters, id) ? files.starters[id] : id,
          starter: id,
        })),
      });
    } else
      fail(
        new Error("this browser cannot save apps; New app, Duplicate, Rename and Delete need OPFS"),
      );
  } else if (request.type === "host:eval") {
    serially(() => evaluate(request.code)).then(
      (value) => reply({ text: inspect(value) }),
      (e: unknown) => reply({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }),
    );
  } else if (request.type === "host:generate") {
    serially(() => generate(vfs, Trails as Parameters<typeof generate>[1], request.args)).then(
      (written) => reply({ files: written }),
      (e: unknown) => reply({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }),
    );
  } else if (request.type === "host:generators") {
    serially(() => generators(vfs, Trails as Parameters<typeof generators>[1])).then(
      (list) => reply({ generators: list }),
      (e: unknown) => reply({ error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) }),
    );
  } else if (request.type === "host:tables") {
    serially(async () => sqlite.tables("browser.db")).then(
      (tables) => reply({ tables }),
      (e: unknown) => reply({ error: String(e) }),
    );
  } else if (request.type === "host:rows") {
    serially(async () => sqlite.rows("browser.db", request.table, 100)).then(
      (rows) => reply({ rows }),
      (e: unknown) => reply({ error: String(e) }),
    );
  }
});

let Base: unknown = null;
let DatabaseTasks: unknown = null;
post({ type: "files", files: appFiles(), open: opened?.value ?? null, starter: starterName });

const NULL_BODY = new Set([101, 204, 205, 304]);

function respond(
  port: MessagePort,
  status: number,
  headers: [string, string][],
  body: ArrayBuffer | Uint8Array | string | null,
) {
  port.postMessage({ status, headers, body: NULL_BODY.has(status) ? null : body });
}

type RackResponse = Parameters<typeof rackResult>[0];
let app: { call(env: unknown): Promise<unknown> } | null = null;
let bootError: unknown = null;

async function signInAs(
  [email_address, password]: [string, string],
  jar = cookies,
): Promise<boolean> {
  const call = async (method: string, path: string, body: string | null) => {
    const headers: [string, string][] = body
      ? [["content-type", "application/x-www-form-urlencoded"]]
      : [];
    const data = body === null ? null : new TextEncoder().encode(body).buffer;
    const env = rackEnv(
      method,
      `${location.origin}${previewPath}${path}`,
      headers,
      data,
      previewPath,
    );
    const cookie = jar.header();
    if (cookie) env.HTTP_COOKIE = cookie;
    if (jar !== cookies) env.REMOTE_ADDR = "192.0.2.1";
    const response = await rackResult((await app!.call(env)) as RackResponse);
    for (const [name, line] of response.headers)
      if (name.toLowerCase() === "set-cookie") jar.store(line);
    return {
      status: response.status,
      text: new TextDecoder().decode(response.body ?? new Uint8Array()),
    };
  };
  const form = await call("GET", "/session/new", null);
  const token = /name="authenticity_token" value="([^"]*)"/.exec(form.text)?.[1];
  if (form.status !== 200 || token === undefined) {
    console.error(`Could not sign in as ${email_address}: GET /session/new → ${form.status}`);
    return false;
  }
  const { status } = await call(
    "POST",
    "/session",
    new URLSearchParams({ authenticity_token: token, email_address, password }).toString(),
  );
  if (jar === cookies) post({ type: "cookies", cookies: cookies.entries() });
  if (status !== 302 && status !== 303) {
    console.error(`Could not sign in as ${email_address}: POST /session → ${status}`);
    return false;
  }
  return true;
}

async function signInGuest(
  guest: string,
  request: { method: string; headers: [string, string][] },
): Promise<boolean> {
  const jar = guestJar(guest);
  if (settledGuests.has(guest) || guestAccounts.length === 0) return false;
  if (request.method !== "GET") {
    settledGuests.add(guest);
    return false;
  }
  const page = request.headers.some(
    ([name, value]) => name.toLowerCase() === "accept" && value.includes("text/html"),
  );
  if (!page) return false;
  const account = guestAccounts[[...guestJars.keys()].indexOf(guest) % guestAccounts.length];
  const signedIn = await signInAs(account, jar).catch((e: unknown) => {
    console.error(e);
    return false;
  });
  const failed = (guestFailures.get(guest) ?? 0) + 1;
  if (signedIn || failed === GUEST_SIGN_IN_TRIES) settledGuests.add(guest);
  if (signedIn) return true;
  guestFailures.set(guest, failed);
  console.error(
    `Share app guest ${guest.slice(0, 8)} was not signed in as ${account[0]}; ${failed === GUEST_SIGN_IN_TRIES ? "no more tries" : "its next page tries again"}`,
  );
  return false;
}

async function upgrade(request: Extract<SwRequest, { type: "sw:socket" }>, port: MessagePort) {
  const refuse = () => port.postMessage({ type: "close", code: 1006, reason: "" });
  if (!app) return refuse();
  const id = seatPort(port);
  const env = rackEnv(
    "GET",
    request.url.replace(/^ws/, "http"),
    [
      ["connection", "Upgrade"],
      ["upgrade", "websocket"],
      ["sec-websocket-protocol", request.protocols.join(", ")],
      ["origin", new URL(request.url).origin.replace(/^ws/, "http")],
      [TAB_PORT_HEADER, id],
    ],
    null,
    previewPath,
  );
  const cookie = (request.guest ? guestJar(request.guest) : cookies).header();
  if (cookie) env.HTTP_COOKIE = cookie;
  try {
    const [status] = (await serially(() => app!.call(env), false)) as RackResponse;
    if (status !== -1) refuseUpgrade(id);
  } catch (e) {
    console.error(e);
    refuseUpgrade(id);
  }
}

async function handle(request: SwRequest, port: MessagePort): Promise<void> {
  if (request.type === "sw:socket") return upgrade(request, port);
  const url = new URL(request.url);
  if (url.pathname.startsWith(moduleBase)) {
    const path = `/${decodeURIComponent(url.pathname.slice(moduleBase.length))}`;
    try {
      const js =
        (await generatorModule(path)) ??
        (await engineModule(starterFiles, path, moduleBase, url.search, host.generationOf)) ??
        transpile(
          vfs.readText(path),
          path,
          pkgBase,
          host.generationOf,
          (p) => moduleFile(vfs, p),
          reloadedPackage,
        );
      respond(port, 200, [["content-type", "text/javascript; charset=utf-8"]], js);
    } catch (e) {
      refusedModule = true;
      respond(port, 404, [["content-type", "text/plain"]], String(e));
    }
    return;
  }
  if (url.pathname.startsWith(pkgBase)) {
    const shim = packageShim(
      starterFiles.packages,
      decodeURIComponent(url.pathname.slice(pkgBase.length)),
    );
    if (shim == null) {
      refusedModule = true;
      const name = decodeURIComponent(url.pathname.slice(pkgBase.length));
      console.error(
        `Cannot import "${name}": the browser runtime bundles only ${Object.keys(starterFiles.packages).join(", ")}`,
      );
      respond(port, 404, [["content-type", "text/plain"]], `unknown package ${name}`);
      return;
    }
    respond(port, 200, [["content-type", "text/javascript; charset=utf-8"]], shim);
    return;
  }
  if (
    !request.guest &&
    /^(GET|HEAD)$/.test(request.method) &&
    url.pathname.startsWith(`${previewPath}${MESSAGES}`)
  ) {
    const { status, contentType, body } = messageResponse(
      vfs,
      url.pathname.slice(previewPath.length),
    );
    respond(port, status, [["content-type", contentType]], body);
    return;
  }
  if (!app) {
    const text = bootError
      ? `<h1>trails failed to boot</h1><pre>${escapeHtml(format([bootError]))}</pre>`
      : "<p>trails is booting…</p>";
    respond(port, 503, [["content-type", "text/html; charset=utf-8"]], text);
    return;
  }
  await serially(async () => {
    const started = performance.now();
    const logRequest = (status: number) =>
      post({
        type: "request",
        text: `${request.method} ${(url.pathname.startsWith(previewPath) ? url.pathname.slice(previewPath.length) : url.pathname) || "/"}${url.search} → ${status} (${Math.round(performance.now() - started)}ms)`,
      });
    try {
      const env = rackEnv(request.method, request.url, request.headers, request.body, previewPath);
      if (
        request.guest &&
        (await signInGuest(request.guest, request)) &&
        env.PATH_INFO === "/session/new"
      ) {
        respond(port, 302, [["location", `${location.origin}${previewPath}/`]], null);
        logRequest(302);
        return;
      }
      const jar = request.guest ? guestJar(request.guest) : cookies;
      const cookie = jar.header();
      if (cookie) env.HTTP_COOKIE = cookie;
      else delete env.HTTP_COOKIE;
      if (request.guest) {
        env.REMOTE_ADDR = "192.0.2.1";
        Object.defineProperty(env, "action_dispatch.show_detailed_exceptions", {
          get: () => false,
          set: () => {},
          enumerable: true,
        });
      }
      const response = await rackResult((await app!.call(env)) as RackResponse);
      const setCookies = response.headers.filter(([name]) => name.toLowerCase() === "set-cookie");
      if (setCookies.length) {
        for (const [, line] of setCookies) jar.store(line);
        if (!request.guest) post({ type: "cookies", cookies: cookies.entries() });
      }
      const html = response.headers.some(
        ([name, value]) => name.toLowerCase() === "content-type" && /^text\/html\b/i.test(value),
      );
      const body = html ? withCable(response.body) : response.body;
      const headers: [string, string][] =
        body === response.body
          ? response.headers
          : response.headers
              .filter(([name]) => name.toLowerCase() !== "content-length")
              .map(([name, value]) => [
                name,
                name.toLowerCase() === "content-security-policy"
                  ? value.replace(
                      /(^|;\s*)script-src(?=\s|;|$)(?![^;]*'self')/,
                      "$1script-src 'self'",
                    )
                  : value,
              ]);
      respond(port, response.status, headers, body);
      logRequest(response.status);
    } catch (e) {
      console.error(e);
      respond(
        port,
        500,
        [["content-type", "text/html; charset=utf-8"]],
        `<h1>trails could not answer the request</h1><pre>${escapeHtml(format([e]))}</pre>`,
      );
      logRequest(500);
    }
  });
}

const CABLE_SCRIPT = `<script type="module" src="${pkgBase}${encodeURIComponent("@blazetrails/browser-runtime/preview-cable.ts")}"></script>`;

const SOCKET_SCRIPT = `<script type="module" src="${pkgBase}${encodeURIComponent("@blazetrails/browser-runtime/preview-socket.ts")}"></script>`;

function withCable(body: Uint8Array | null): Uint8Array | null {
  if (!body) return body;
  let html = new TextDecoder().decode(body);
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) {
    const at = head.index + head[0].length;
    html = `${html.slice(0, at)}${SOCKET_SCRIPT}${html.slice(at)}`;
  }
  if (!html.includes("<turbo-cable-stream-source"))
    return head ? new TextEncoder().encode(html) : body;
  const at = html.includes("</head>") ? html.indexOf("</head>") : html.length;
  return new TextEncoder().encode(`${html.slice(0, at)}${CABLE_SCRIPT}${html.slice(at)}`);
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
}

answer = (request, port) => {
  handle(request, port).catch((e) => console.error(e));
};
for (const [request, port] of waiting.splice(0)) answer(request, port);

function inspect(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "function") return `[Function ${value.name || "anonymous"}]`;
  if (value instanceof Error) return describe(value);
  if (Array.isArray(value)) return `[${value.map(inspect).join(", ")}]`;
  if (typeof value === "object" && value !== null && "attributes" in value) {
    const attributes: unknown = value.attributes;
    if (typeof attributes === "object" && attributes !== null) {
      const pairs = Object.entries(attributes).map(([k, v]) => `${k}: ${inspect(v)}`);
      return `#<${value.constructor.name} ${pairs.join(", ")}>`;
    }
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

type TrailsApplication = NonNullable<typeof import("@blazetrails/trailties").Trails.application>;

async function deviseMappings(
  application: TrailsApplication,
): Promise<{ name: string; session: string; className: string; file?: string }[]> {
  const { TopLevel, camelize } = await import("@blazetrails/activesupport");
  const { Devise } = TopLevel as {
    Devise?: { mappings: Record<string, { name: string; className: string }> };
  };
  if (!Devise) return [];
  let cpaths: [string, string][] = [];
  try {
    cpaths = Object.entries(await application.autoloaders.main.allExpectedCpaths());
  } catch (e) {
    console.error("The editor cannot type Devise's models:", e);
  }
  return Object.values(Devise.mappings).map(({ name, className }) => ({
    name: camelize(name),
    session: `${camelize(name, "lower")}Session`,
    className,
    file: cpaths.find(
      ([path, cpath]) => path.endsWith(".ts") && cpath === className.replace(/^::/, ""),
    )?.[0],
  }));
}

const consoleScope: Record<string, unknown> = {};

async function evaluate(code: string): Promise<unknown> {
  if (!app) throw new Error("the application is not running");
  const scope: Record<string, unknown> = { Trails, Base, DatabaseTasks };
  for (const path of Object.keys(vfs.files()).filter((p) =>
    /^\/app\/models\/(?!.*\.d\.ts$).*\.ts$/.test(p),
  )) {
    Object.assign(scope, await import(`${moduleBase}${path.slice(1)}`));
  }
  scope.__scope = consoleScope;
  const names = Object.keys(scope).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
  const run = new Function(...names, `return ${consoleLine(code)}`) as (
    ...values: unknown[]
  ) => Promise<unknown>;
  return run(...names.map((n) => scope[n]));
}

async function drawInfoRoutes(application: TrailsApplication): Promise<void> {
  const { Trails } = await import("@blazetrails/trailties");
  if (Trails.env.isDevelopment()) return;
  await Trails.loadPath["trails/info_controller"]();
  Mapper.routeSourceLocations = true;
  application.routes().prepend(function () {
    for (const action of ["properties", "routes", "notes", "api"])
      this.get(`/trails/info/${action}`, { to: `trails/info#${action}`, internal: true });
    this.get("/trails/info", { to: "trails/info#index", internal: true });
  });
}

await serially(async () => {
  try {
    const problems = Object.entries(vfs.files()).flatMap(([path, source]) =>
      path.endsWith(".ts") && typeof source === "string" ? syntaxErrors(source, path) : [],
    );
    post({ type: "problems", problems });
    if (problems.length) {
      const lines = problems.map((p) => `${p.path}:${p.line}:${p.column} ${p.message}`);
      throw new SyntaxError(`the app has syntax errors\n  ${lines.join("\n  ")}`);
    }
    const viewProblems = Object.entries(vfs.files()).flatMap(([path, source]) =>
      path.endsWith(".tse") && typeof source === "string" ? templateProblems(source, path) : [],
    );
    if (viewProblems.length) {
      post({ type: "problems", problems: viewProblems });
      for (const p of viewProblems) console.error(`${p.path}:${p.line}:${p.column} ${p.message}`);
    }
    status("Booting the application…");
    const trailties =
      (await import("@blazetrails/trailties")) as typeof import("@blazetrails/trailties");
    Trails = trailties.Trails;
    const { onLoad } = await import("@blazetrails/activesupport");
    onLoad("after_initialize", { yield: true }, drawInfoRoutes);
    await import(`${moduleBase}config/environment.ts`);
    status("Running migrations…");
    const activerecord = await import("@blazetrails/activerecord");
    const tasks = await import("@blazetrails/activerecord/tasks/database-tasks.js");
    DatabaseTasks = tasks.DatabaseTasks;
    const { ImageDatabaseTasks } = await import("./image-database-tasks.ts");
    tasks.DatabaseTasks.registerTask(/sqlite/, ImageDatabaseTasks);
    for (const table of image.IMAGE_TABLES) {
      if (!activerecord.SchemaDumper.ignoreTables.includes(table)) {
        activerecord.SchemaDumper.ignoreTables.push(table);
      }
    }
    Base = activerecord.Base;
    const pool = activerecord.Base.connectionPool();
    await pool.migrationContext.migrate();
    if (activerecord.dumpSchemaAfterMigration()) {
      const { StringIO } = await import("@blazetrails/ruby-compat/string-io");
      const io = await activerecord.SchemaDumper.dump(pool, new StringIO(), { schemaFormat: "ts" });
      if (!vfs.get("/db/schema.ts") || vfs.readText("/db/schema.ts") !== io.string()) {
        vfs.write("/db/schema.ts", io.string());
      }
      post({ type: "schema", path: "/db/schema.ts", text: io.string() });
    }
    pool.schemaReflection.clearBang();
    await pool.schemaReflection.loadAllBang(pool);
    if (seedPending) {
      status("Seeding the database…");
      await tasks.DatabaseTasks.loadSeed();
      await image.seedDone(imageDb);
    }
    await image.shiftDates(imageDb, new Date());
    if (storage === "memory") {
      try {
        const bytes = await sqlite.exportDatabase("browser.db");
        if (bytes) post({ type: "db", bytes }, [bytes.buffer]);
      } catch (e) {
        console.error("Could not keep the in-memory database:", e);
      }
    }
    const application = trailties.Trails.application!;
    application.reloadRoutesUnlessLoaded();
    app = application;
    const signIn = await image.pendingSignIn(
      imageDb,
      Object.keys(files.cookies ?? {}).length === 0,
    );
    if (signIn && (await signInAs(signIn))) await image.signedIn(imageDb);
    guestAccounts = await image.guestSignIns(imageDb);
    status("Running");
    post({
      type: "booted",
      types: {
        helperNames: application.routes().namedRoutes.helperNames(),
        deviseMappings: await deviseMappings(application),
      },
    });
  } catch (e) {
    bootError = e;
    bootFailed(e);
  }
}, false);
