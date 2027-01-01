import type { Editor } from "./editor.ts";
import { EXAMPLES } from "./examples.ts";
import { installGenerate } from "./generate.ts";
import { openMail } from "./mail.ts";
import { opened, reopen } from "./requested-app.ts";
import routesPageCss from "./routes-page.css?raw";
import { loadDatabase, saveDatabase } from "./storage.ts";
import { templateFiles as exampleFiles } from "./templates.ts";
import typeCheckUrl from "virtual:trails-type-check-url";
import type { BootedTypes } from "./type-check.ts";
import type { CheckResult } from "./type-check.worker.ts";
import { shareApp } from "./share.ts";
import { type Changes, WriteQueue } from "./write-queue.ts";

const linked = new URLSearchParams(location.hash.slice(1));
const example = opened.app;
const FILES_KEY = `trails-browser:${example}:files`;
const COOKIES_KEY = `trails-browser:${example}:cookies`;
const TMP_KEY = `trails-browser:${example}:tmp`;
const CURRENT_KEY = `trails-browser:${example}:current`;
const LEGACY_KEYS = ["files", "cookies", "tmp", "current"];
const LEGACY_DB_KEY = "trails-browser:db";
const LAYOUT_KEY = "trails-browser:layout";
const ISOLATING_KEY = "trails-browser:isolating";
const HINT_KEY = "trails-browser:hint-seen";
const LONG_LINE = 600;
const MAX_LINES = 3000;

type Problem = {
  path: string;
  line: number;
  column: number;
  message: string;
  severity?: "warning";
};
type Table = { name: string; count: number };
type Rows = { columns: string[]; values: unknown[][] };
type App = { id: string; name: string; starter: string };

let apps: App[] = [];
const appName = () =>
  apps.find((a) => a.id === example)?.name ??
  (Object.hasOwn(EXAMPLES, example) ? EXAMPLES[example].title : example);

const starterOf = () => apps.find((a) => a.id === example)?.starter ?? example;

let isolated = crossOriginIsolated;
let warnedNotIsolated = false;
async function isolate(): Promise<void> {
  const starter = starterOf();
  if (isolated) return sessionStorage.removeItem(ISOLATING_KEY);
  if (!Object.hasOwn(EXAMPLES, starter) || !EXAMPLES[starter].isolate) return;
  const tries = Number(sessionStorage.getItem(ISOLATING_KEY));
  if (tries >= 3) {
    if (!warnedNotIsolated)
      log("warn", "This browser could not isolate the page, so images are not analyzed.");
    warnedNotIsolated = true;
    return;
  }
  const policy = tries === 2 || /^Apple/.test(navigator.vendor) ? "require-corp" : "credentialless";
  const { port1, port2 } = new MessageChannel();
  await new Promise((resolve) => {
    port1.onmessage = resolve;
    setTimeout(resolve, 3000);
    navigator.serviceWorker.controller?.postMessage({ type: "sw:isolate", policy }, [port2]);
  });
  sessionStorage.setItem(ISOLATING_KEY, String(tries + 1));
  location.reload();
  return new Promise(() => {});
}

function templateFiles(): Promise<Record<string, string>> {
  const starter = starterOf();
  return exampleFiles(Object.hasOwn(EXAMPLES, starter) ? starter : "blog");
}

/**
 * Moves what the playground kept before it had more than one example (the
 * blog's files under unprefixed keys, its database as base64) to the blog's
 * keys and IndexedDB.
 */
async function migrateLegacyStorage(): Promise<void> {
  for (const name of LEGACY_KEYS) {
    const value = localStorage.getItem(`trails-browser:${name}`);
    if (value === null) continue;
    localStorage.setItem(`trails-browser:blog:${name}`, value);
    localStorage.removeItem(`trails-browser:${name}`);
  }
  const text = localStorage.getItem(LEGACY_DB_KEY);
  if (text === null) return;
  try {
    await saveDatabase(
      "blog",
      Uint8Array.from(atob(text), (c) => c.charCodeAt(0)),
    );
  } catch {
    log("warn", "The database saved by an older playground could not be read; it was discarded.");
  }
  localStorage.removeItem(LEGACY_DB_KEY);
}

/** False when another tab holds this example, so this tab's edits are not saved over that one's. */
let owner = true;
let storageFull = false;
function store(key: string, value: string | null): void {
  if (!owner) return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    if (storageFull) return;
    storageFull = true;
    log("warn", "This page's browser storage is full: changes from here on are not kept.");
  }
}

function stored<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? fallback;
  } catch {
    return fallback;
  }
}

function storeTmp(): void {
  const kept = Object.entries(tmp).filter(
    ([path, data]) => typeof data === "string" && !path.startsWith("/tmp/letter-opener/"),
  );
  store(TMP_KEY, JSON.stringify(Object.fromEntries(kept)));
}

document.documentElement.dataset.started = "";
const tabId = crypto.randomUUID().slice(0, 8);
/** A read-only mirror of the app's files: the runtime is the image's only writer. */
let files: Record<string, string> = {};
let mirrored = false;
const waitingForRuntime: (() => void)[] = [];
let listening = false;
const writes = new WriteQueue((batch) =>
  ask<{ files: Record<string, string> }>("host:write", { files: batch }).then(
    ({ files: list }) => mirror(list),
    (e: unknown) => {
      log("warn", `The edit was not saved yet: ${String(e)}`);
      throw e;
    },
  ),
);
let legacy: {
  db?: Uint8Array;
  files?: Record<string, string>;
  meta: Record<string, string>;
} | null = null;
let resetDb = false;
let memoryDb: Uint8Array | null = null;
let saving: Promise<void> = Promise.resolve();
let savePending = false;
let tmp: Record<string, string | Uint8Array> = {};
let cookies: Record<string, string> = {};
let current = "";
let openRoute: string | null = null;
let session = 0;
let runtime: HTMLIFrameElement | null = null;
let problems: Problem[] = [];
let typeWarnings: Problem[] = [];
let checker: Worker | null = null;
let typeChecking = false;
let runtimeStarter = "blog";
let bootedTypes: BootedTypes = { helperNames: [], deviseMappings: [] };
let bootedSession = 0;
let checkTimer: ReturnType<typeof setTimeout> | undefined;
let checkInput: { files: Record<string, string>; booted: BootedTypes } | null = null;

const allProblems = (): Problem[] => [...typeWarnings, ...problems];

const CHECK_ATTEMPTS = 3;
const BOOT_ATTEMPTS = 3;

function checkInputChanged(): boolean {
  if (checkInput?.booted !== bootedTypes) return true;
  const before = checkInput.files;
  const paths = Object.keys(files);
  return (
    paths.length !== Object.keys(before).length ||
    paths.some((path) => !Object.hasOwn(before, path) || before[path] !== files[path])
  );
}

/** Phones show no editor, so they load no type checker either: TypeScript and trails-tsc stay off the wire. */
function checkTypes(attempt = 1): void {
  clearTimeout(checkTimer);
  if (typeChecking && wide.matches && !checkInputChanged()) return;
  checker?.terminate();
  checker = null;
  checkInput = null;
  typeChecking = wide.matches;
  $("problems").ariaBusy = String(typeChecking);
  if (!typeChecking) return;
  checkTimer = setTimeout(
    () => {
      if (!wide.matches) return checkTypes();
      checker = startChecker(attempt);
      checkInput = { files: { ...files }, booted: bootedTypes };
      checker.postMessage({ checker: typeCheckUrl, starter: runtimeStarter, ...checkInput });
    },
    300 * 4 ** (attempt - 1),
  );
}

function startChecker(attempt: number): Worker {
  const run = bootedSession;
  const worker = new Worker(new URL("./type-check.worker.ts", import.meta.url), {
    type: "module",
  });
  const stop = () => {
    worker.terminate();
    if (checker === worker) checker = null;
  };
  const fail = (message: string, retry: boolean) => {
    if (checker !== worker) return;
    stop();
    checkInput = null;
    if (retry && attempt < CHECK_ATTEMPTS) return checkTypes(attempt + 1);
    $("problems").ariaBusy = "false";
    log("warn", `The type checker stopped: ${message}`);
  };
  worker.onmessage = ({ data }: MessageEvent<CheckResult>) => {
    if (checker !== worker) return;
    if ("error" in data) return fail(data.error, !data.loaded);
    typeWarnings = data.problems;
    renderProblems();
    $("problems").dataset.checkedSession = String(run);
    $("problems").ariaBusy = "false";
    stop();
  };
  worker.onerror = (e) => fail(e.message, true);
  return worker;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const tree = $<HTMLElement>("tree");
const preview = $<HTMLIFrameElement>("preview");
const consoleEl = $<HTMLElement>("console");
const urlInput = $<HTMLInputElement>("url");
let urlEdited = false;
let urlStale = false;
const statusEl = $<HTMLElement>("status");
const filter = $<HTMLSelectElement>("filter");
const overlay = $("overlay");

function renderProblems(): void {
  const list = $("problems");
  list.dataset.files = [...new Set(allProblems().map((p) => p.path))].join(" ");
  const mine = allProblems().filter((p) => p.path === current);
  list.hidden = mine.length === 0;
  list.replaceChildren(
    ...mine.map((p) => {
      const item = document.createElement("li");
      const jump = document.createElement("button");
      jump.textContent = `Line ${p.line}: ${p.message}`;
      jump.classList.toggle("warning", p.severity === "warning");
      jump.onclick = () => code?.goToLine(p.line);
      item.append(jump);
      return item;
    }),
  );
  code?.mark(mine.map((p) => ({ ...p, warning: p.severity === "warning" })));
}

function appendAnsi(parent: HTMLElement, text: string): void {
  let color: string | null = null;
  let bold = false;

  // eslint-disable-next-line no-control-regex -- ESC opens an SGR sequence
  for (const [i, part] of text.split(/\x1b\[([\d;]*)m/).entries()) {
    if (i % 2 === 1) {
      for (const code of part.split(";").map(Number)) {
        if (code === 0) [color, bold] = [null, false];
        else if (code === 1) bold = true;
        else if (code >= 30 && code <= 37) color = `var(--ansi-${code - 30})`;
      }
      continue;
    }
    if (!part) continue;
    const span = document.createElement("span");
    span.textContent = part;
    if (color) span.style.color = color;
    if (bold) span.style.fontWeight = "bold";
    parent.append(span);
  }
}

const FRAMEWORK_TRACE = "\n\u0000framework\n";
const SQL = /\b(SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE (TABLE|INDEX)|TRANSACTION)\b/;
const ALWAYS = new Set(["system", "input", "result"]);

function shown(level: string, text: string): boolean {
  if (ALWAYS.has(level)) return true;
  switch (filter.value) {
    case "requests":
      return level === "request";
    case "sql":
      return SQL.test(text);
    case "problems":
      return level === "warn" || level === "error";
    default:
      return true;
  }
}

function log(level: string, text: string): void {
  const stick = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 40;
  const line = document.createElement("div");
  line.className = level;
  line.dataset.level = level;
  line.dataset.text = text;
  const [own, framework] = text.split(FRAMEWORK_TRACE);
  if (framework !== undefined) {
    appendAnsi(line, own);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    const frames = framework.split("\n").filter(Boolean);
    summary.textContent = `Framework Trace (${frames.length} frames)`;
    details.append(summary, frames.join("\n"));
    line.append(details);
  } else if (text.length > LONG_LINE) {
    appendAnsi(line, text.slice(0, LONG_LINE));
    const more = document.createElement("button");
    more.className = "more";
    more.textContent = `… ${text.length - LONG_LINE} more characters`;
    more.onclick = () => {
      line.replaceChildren();
      appendAnsi(line, text);
    };
    line.append(more);
  } else {
    appendAnsi(line, text);
  }
  line.hidden = !shown(level, text);
  consoleEl.append(line);
  while (consoleEl.childElementCount > MAX_LINES) consoleEl.firstElementChild!.remove();
  if (stick) consoleEl.scrollTop = consoleEl.scrollHeight;
}

filter.addEventListener("change", () => {
  for (const line of consoleEl.children as HTMLCollectionOf<HTMLElement>) {
    line.hidden = !shown(line.dataset.level!, line.dataset.text!);
  }
  consoleEl.scrollTop = consoleEl.scrollHeight;
});

let precacheExcept: string[] | null = null;
let booted = false;
function precache(except: string[]): void {
  const unlisted = Object.entries(EXAMPLES)
    .filter(([id, e]) => e.precache === false && id !== example)
    .flatMap(([id]) => [`images/${id}.sqlite`, `assets/starter-${id}-`, `assets/editor-${id}-`]);
  precacheExcept = [...except, ...unlisted];
  if (booted) flushPrecache();
}
function flushPrecache(): void {
  if (!precacheExcept) return;
  const except = isolated ? precacheExcept : [...precacheExcept, "assets/starter-chat-vips"];
  precacheExcept = null;
  const post = (): void =>
    navigator.serviceWorker?.controller?.postMessage({ type: "sw:precache", except });
  if ("requestIdleCallback" in window) requestIdleCallback(post, { timeout: 5000 });
  else setTimeout(post, 1000);
}

function loaded(): void {
  delete document.documentElement.dataset.loading;
}

function shrinkLoading(): void {
  const { dataset } = document.documentElement;
  if (dataset.loading) dataset.loading = "preview";
}

function setStatus(text: string): void {
  if (text === "Running" && !booted) {
    booted = true;
    flushPrecache();
  }
  statusEl.textContent = $("loading-step").textContent = text;
  statusEl.dataset.state =
    text === "Running" ? "ok" : /failed|could not/i.test(text) ? "error" : "busy";
  if (statusEl.dataset.state === "error") loaded();
}

function renderConsoleHint(): void {
  const model = Object.keys(files)
    .sort()
    .map((path) => /^\/app\/models\/([^/.]+)\.ts$/.exec(path)?.[1])
    .find((base) => base && base !== "application-record");
  const example = model
    ? `await ${model.replace(/(^|-)(\w)/g, (_, _dash: string, c: string) => c.toUpperCase())}.count()`
    : "1 + 1";
  $<HTMLInputElement>("repl-input").placeholder = example;
  $("hint-example").textContent = example;
}

const treeRows = new Map<string, HTMLElement>();

function treeRow(path: string, tag: "div" | "button"): HTMLElement {
  let el = treeRows.get(path);
  if (!el) treeRows.set(path, (el = document.createElement(tag)));
  return el;
}

function isBuiltAhead(path: string): boolean {
  return "/config/vite.json" in files && path.startsWith("/app/javascript/");
}

function renderTree(): void {
  renderConsoleHint();
  const rows: [string, HTMLElement][] = [];
  const deleteFile = $<HTMLButtonElement>("delete-file");
  deleteFile.disabled = Object.keys(files).length === 1 || isBuiltAhead(current);
  deleteFile.title = isBuiltAhead(current)
    ? "This file is built ahead, so the preview runs the playground build."
    : deleteFile.disabled
      ? "This is the app's only file. Reset files brings the example back."
      : "";
  const broken = new Set(problems.map((p) => p.path));
  let lastDirs: string[] = [];
  for (const path of Object.keys(files).sort()) {
    const parts = path.slice(1).split("/");
    const dirs = parts.slice(0, -1);
    dirs.forEach((dir, i) => {
      if (lastDirs[i] === dir && dirs.slice(0, i).join("/") === lastDirs.slice(0, i).join("/"))
        return;
      const dirPath = `/${dirs.slice(0, i + 1).join("/")}/`;
      const el = treeRow(dirPath, "div");
      el.className = "dir";
      el.style.paddingLeft = `${0.75 + i}rem`;
      el.textContent = `${dir}/`;
      rows.push([dirPath, el]);
    });
    lastDirs = dirs;
    const el = treeRow(path, "button");
    el.classList.add("file");
    el.classList.toggle("active", path === current);
    el.classList.toggle("broken", broken.has(path));
    el.setAttribute("role", "treeitem");
    el.setAttribute("aria-selected", String(path === current));
    el.style.paddingLeft = `${0.75 + dirs.length}rem`;
    if (!el.textContent) el.textContent = parts.at(-1)!;
    el.title = path;
    el.onclick = () => open(path);
    rows.push([path, el]);
  }
  const listed = new Map(rows);
  for (const [path, el] of treeRows) {
    if (listed.has(path)) continue;
    el.remove();
    treeRows.delete(path);
  }
  rows.forEach(([, el], i) => {
    if (tree.children[i] !== el) tree.insertBefore(el, tree.children[i] ?? null);
  });
}

tree.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const items = [...tree.querySelectorAll<HTMLElement>(".file")];
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = items[at + (e.key === "ArrowDown" ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
});

function open(path: string): void {
  current = path;
  store(CURRENT_KEY, path);
  code?.prune(Object.keys(files));
  code?.open(path, files[path] ?? "");
  const builtAhead = isBuiltAhead(path);
  code?.view.updateOptions({
    readOnly: builtAhead,
    readOnlyMessage: { value: "Built ahead: edits apply only to a local build." },
  });
  $("built-ahead").hidden = !builtAhead;
  $<HTMLButtonElement>("rename-file").disabled = builtAhead;
  $("editor-path").textContent = path;
  renderTree();
  renderProblems();
  showPhoneSource();
  saveHash();
}

function saveHash(): void {
  if (opened.leaving) return;
  const hash = new URLSearchParams({ app: example });
  if (current) hash.set("file", current);
  const path = previewLocation() ?? (urlEdited ? "" : urlInput.value);
  if (path) hash.set("path", path);
  window.history.replaceState(window.history.state, "", `#${hash}`);
}

function openAt(path: string, line: number): void {
  if (!(path in files)) return;
  open(path);
  if (code) code.goToLine(line);
  else $<HTMLDetailsElement>("phone-code").open = true;
}

const phoneFile = $<HTMLSelectElement>("phone-file");
function showPhoneSource(): void {
  if (wide.matches) return;
  const paths = Object.keys(files).sort();
  if ([...phoneFile.options].map((o) => o.value).join("\n") !== paths.join("\n")) {
    phoneFile.replaceChildren(...paths.map((path) => new Option(path, path)));
  }
  phoneFile.value = current;
  $("phone-source").textContent = files[current] ?? "";
}
phoneFile.addEventListener("change", () => open(phoneFile.value));
addEventListener("hashchange", () => {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (!location.hash || (hash.get("app") ?? example) !== example) return reopen();
  const file = hash.get("file");
  const line = Number(hash.get("line"));
  if (file && (file !== current || line)) openAt(file, line || 1);
  const path = hash.get("path");
  if (path && path !== previewLocation()) navigate(path);
});

const restartsApp = (path: string) => !path.startsWith("/db/migrate/");

/** Sends edits, creates, renames and deletes to the runtime, which writes them into the image. */
function write(changes: Changes): void {
  for (const [path, text] of Object.entries(changes)) {
    if (text === null) delete files[path];
    else files[path] = text;
  }
  writes.add(changes);
  if (Object.keys(changes).some(restartsApp)) {
    editedSinceBoot = true;
    bootAttempt = 1;
  }
  flushWrites();
  if (typeChecking) checkTypes();
}

function flushWrites(): void {
  if (listening) writes.flush();
}

function mirror(list: Record<string, string>): void {
  files = { ...list };
  writes.applyTo(files);
  keepFiles();
  renderTree();
}

/** Without OPFS nothing outlives the page, so the files are also kept in `localStorage`. */
function keepFiles(): void {
  if (document.body.dataset.storage === "memory") store(FILES_KEY, JSON.stringify(files));
}

/** Runs `fn` once every edit made so far is in the image. */
function afterWrites(fn: () => void): void {
  if (!listening) {
    waitingForRuntime.push(() => afterWrites(fn));
    return;
  }
  flushWrites();
  writes.settled().then(fn, fn);
}

const hinted = new Set<string>();
let restartTimer: ReturnType<typeof setTimeout> | undefined;
function edited(value: string): void {
  write({ [current]: value });
  restartAfterEdit();
}
function restartAfterEdit(): void {
  clearTimeout(restartTimer);
  if (!restartsApp(current)) {
    if (hinted.has(current)) return;
    hinted.add(current);
    log(
      "system",
      "Edits to a migration wait for Restart (Ctrl+S), so a half-written one never runs. One that already ran needs Reset database to run again.",
    );
    return;
  }
  if ($<HTMLInputElement>("autorun").checked) restartTimer = setTimeout(restart, 800);
}
let code: Editor | null = null;
const wide = matchMedia("(min-width: 861px)");
async function loadEditor(): Promise<void> {
  if (code || !wide.matches) return;
  wide.removeEventListener("change", onWiden);
  precache([]);
  const { Editor } = await import("./editor.ts");
  code = new Editor($("code"), edited, restartByHand, () => $("back").focus());
  Object.assign(globalThis, { playgroundEditor: code });
  if (current) open(current);
  const line = Number(linked.get("line"));
  if (line && current === linked.get("file") && current in files) {
    code.goToLine(line);
    linked.delete("line");
  }
}
function onWiden(): void {
  loadEditor().catch((e: unknown) => log("error", `The editor did not load: ${String(e)}`));
}
function checkUnchecked(): void {
  if (wide.matches && !typeChecking) checkTypes();
}
wide.addEventListener("change", onWiden);
wide.addEventListener("change", checkUnchecked);
wide.addEventListener("change", showPhoneSource);

function className(path: string): string {
  const base = path.split("/").at(-1)!.replace(/\.ts$/, "").replace(/^\d+_/, "");
  return base
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("");
}

function starter(path: string): string {
  if (/\.d\.([^/]+\.)?ts$/.test(path)) return "";
  const name = className(path);
  if (path.startsWith("/app/models/")) {
    return `import { ApplicationRecord } from "./application-record.ts";\n\nexport class ${name} extends ApplicationRecord {}\n`;
  }
  if (path.startsWith("/app/controllers/")) {
    return `import { ApplicationController } from "./application-controller.ts";\n\nexport class ${name} extends ApplicationController {\n  async index(): Promise<void> {}\n}\n`;
  }
  if (path.startsWith("/db/migrate/")) {
    return `import { Migration } from "@blazetrails/activerecord";\n\nexport class ${name} extends Migration.get(8.0) {\n  async change(): Promise<void> {}\n}\n`;
  }
  return "";
}

function isFilePath(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.endsWith("/") &&
    path.split("/").every((part, i) => i === 0 || (part !== "" && part !== ".."))
  );
}

const pathDialog = $<HTMLDialogElement>("path-dialog");
const pathInput = pathDialog.querySelector<HTMLInputElement>("input[name=path]")!;
const pathError = $("path-dialog-error");
function askPath(
  title: string,
  ok: string,
  suggestion: string,
  then: (path: string) => void,
): void {
  $("path-dialog-title").textContent = title;
  $("path-dialog-ok").textContent = ok;
  pathInput.value = suggestion;
  pathError.hidden = true;
  pathDialog.onclose = () => {
    if (pathDialog.returnValue === "ok") then(pathFrom(pathInput.value)!);
  };
  pathDialog.returnValue = "";
  pathDialog.showModal();
  pathInput.select();
}
function pathFrom(answer: string): string | null {
  const trimmed = answer.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}
pathDialog.querySelector("form")!.addEventListener("submit", (e) => {
  if ((e.submitter as HTMLButtonElement | null)?.value !== "ok") return;
  const path = pathFrom(pathInput.value);
  const error =
    !path || !isFilePath(path)
      ? "That is not a file path."
      : path in files
        ? `${path} already exists.`
        : null;
  if (!error) return;
  e.preventDefault();
  pathError.textContent = error;
  pathError.hidden = false;
  pathInput.focus();
});
pathInput.addEventListener("input", () => (pathError.hidden = true));
pathInput.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing) return;
  e.preventDefault();
  pathInput.form!.requestSubmit($<HTMLButtonElement>("path-dialog-ok"));
});

$("new-file").onclick = () => {
  const dir = current.slice(0, current.lastIndexOf("/") + 1);
  const version = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  askPath(
    "New file",
    "Create file",
    dir === "/db/migrate/" ? `${dir}${version}_create_things.ts` : dir,
    (path) => {
      write({ [path]: starter(path) });
      open(path);
      code?.focus();
      if (!path.startsWith("/db/migrate/")) restart();
    },
  );
};
installGenerate($<HTMLDialogElement>("generate-dialog"), $("generate"), {
  ask,
  log,
  wrote(written) {
    const paths = Object.keys(written).sort();
    if (!paths.length) return log("system", "The generator wrote no files.");
    const route = addedRoute(files["/config/routes.ts"] ?? "", written["/config/routes.ts"]);
    for (const path of paths) {
      if (written[path] === null) delete files[path];
      else files[path] = written[path];
    }
    if (typeChecking) checkTypes();
    const added = paths.filter((p) => written[p] !== null);
    open(
      added.find((p) => p.startsWith("/app/")) ??
        added[0] ??
        (current in files ? current : Object.keys(files).sort()[0]),
    );
    if (route) {
      log("system", `The generator added ${route}. The preview opens it once the app restarts.`);
      urlInput.value = route;
      openRoute = route;
    }
    restart();
  },
});

function addedRoute(before: string, after: string | null | undefined): string | null {
  if (!after) return null;
  const had = new Set(before.split("\n"));
  const scopes: { indent: number; name: string }[] = [];
  for (const line of after.split("\n")) {
    if (!line.trim()) continue;
    const indent = line.search(/\S/);
    while (scopes.length && scopes.at(-1)!.indent >= indent) scopes.pop();
    const call = /this\.(namespace|resources?|get)\("([^"]+)"/.exec(line);
    if (!call) continue;
    if (call[1] === "namespace") {
      scopes.push({ indent, name: call[2] });
      continue;
    }
    if (had.has(line)) continue;
    return `/${[...scopes.map((s) => s.name), call[2]].join("/")}`;
  }
  return null;
}
$("rename-file").onclick = () => {
  const from = current;
  askPath(`Rename ${from}`, "Rename", from, (path) => {
    write({ [path]: files[from], [from]: null });
    open(path);
    restart();
  });
};
$("delete-file").onclick = () => {
  const path = current;
  askToConfirm(`Delete ${path}?`, "The file is removed from this app.", "Delete file", () => {
    const text = files[path];
    write({ [path]: null });
    open(Object.keys(files).sort()[0]);
    restart();
    offerUndo(path, text);
  });
};

const UNDO_MS = 10_000;
const undoToast = $("undo");
let undoTimer: ReturnType<typeof setTimeout> | undefined;
function hideUndoLater(): void {
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    if (undoToast.matches(":hover, :focus-within")) hideUndoLater();
    else undoToast.replaceChildren();
  }, UNDO_MS);
}
function offerUndo(path: string, text: string): void {
  const message = document.createElement("span");
  message.textContent = `Deleted ${path}`;
  const undo = document.createElement("button");
  undo.textContent = "Undo";
  undo.onclick = () => {
    clearTimeout(undoTimer);
    undoToast.replaceChildren();
    if (path in files) return log("warn", `${path} exists again, so the delete was not undone.`);
    write({ [path]: text });
    open(path);
    code?.focus();
    restartAfterEdit();
  };
  undoToast.replaceChildren(message, undo);
  hideUndoLater();
}
for (const event of ["pointerenter", "focusin"])
  undoToast.addEventListener(event, () => clearTimeout(undoTimer));
for (const event of ["pointerleave", "focusout"]) undoToast.addEventListener(event, hideUndoLater);

const previewPath = `${import.meta.env.BASE_URL}preview/${tabId}`;

function navigate(path: string): void {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path)) {
    log("system", `The preview serves this app only. Opening ${path} in a new tab.`);
    window.open(path, "_blank", "noopener");
    urlInput.value = previewLocation() ?? "/";
    return;
  }
  const target = path.startsWith("/") ? path : `/${path}`;
  preview.src = `${previewPath}${target}`;
}

function previewLocation(): string | null {
  try {
    const loc = preview.contentWindow!.location;
    if (loc.pathname === previewPath || loc.pathname.startsWith(`${previewPath}/`))
      return loc.pathname.slice(previewPath.length) + loc.search || "/";
  } catch {
    /* cross-origin */
  }
  return null;
}

const LAYOUT_VIEWPORT = 980;

/**
 * Lays out a page with no `<meta name="viewport">` the way a phone browser
 * does: 980 CSS pixels wide, scaled down to fit. An iframe has no layout
 * viewport of its own, so such a page would otherwise be laid out at the
 * pane's width.
 */
function fitPreview(): void {
  let declared = true;
  try {
    declared =
      preview.contentDocument?.querySelector('meta[name="viewport"]') != null ||
      previewLocation()?.startsWith("/trails/info") === true;
  } catch {
    /* cross-origin */
  }
  const wrap = preview.parentElement!;
  const scale = wrap.clientWidth / LAYOUT_VIEWPORT;
  if (declared || scale >= 1) {
    preview.style.removeProperty("width");
    preview.style.removeProperty("height");
    preview.style.removeProperty("transform");
    return;
  }
  preview.style.width = `${LAYOUT_VIEWPORT}px`;
  preview.style.height = `${wrap.clientHeight / scale}px`;
  preview.style.transform = `scale(${scale})`;
}
new ResizeObserver(fitPreview).observe(preview.parentElement!);

const PLAYGROUND_TITLE = document.title;
let titleWatch: MutationObserver | null = null;
function showAppTitle() {
  const app = preview.contentDocument?.title.trim();
  document.title = app ? `${app} · trails playground` : PLAYGROUND_TITLE;
}

preview.addEventListener("load", () => {
  if (booted) loaded();
  fitPreview();
  titleWatch?.disconnect();
  showAppTitle();
  const head = preview.contentDocument?.head;
  if (head) {
    titleWatch = new MutationObserver(showAppTitle);
    titleWatch.observe(head, { childList: true, subtree: true, characterData: true });
  }
  const path = previewLocation();
  $("left-app").hidden = path !== null;
  if (path) {
    if (urlEdited) urlStale = true;
    else urlInput.value = path;
    keepInApp(preview.contentDocument!);
    if (path.startsWith("/trails/info/routes")) showRoutes(preview.contentDocument!);
  } else if (urlEdited) urlStale = true;
  else urlInput.value = "";
  saveHash();
  if (!$("database").hidden) showDatabase();
});
$("back-to-app").onclick = () => navigate("/");

const outsideApp = (url: string | null): url is string =>
  url != null &&
  url.startsWith("/") &&
  !url.startsWith("//") &&
  url !== previewPath &&
  !url.startsWith(`${previewPath}/`);

function keepInApp(doc: Document): void {
  doc.addEventListener(
    "click",
    (e) => {
      const source = (e.target as Element).closest?.<HTMLElement>("a[data-source]");
      if (source) {
        e.preventDefault();
        const [, path, line] = /^(.+):(\d+)$/.exec(source.dataset.source!)!;
        openAt(path, Number(line));
        return;
      }
      const link = (e.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href") ?? null;
      if (outsideApp(href)) link!.setAttribute("href", `${previewPath}${href}`);
    },
    true,
  );
  doc.addEventListener(
    "submit",
    (e) => {
      const form = e.target as HTMLFormElement;
      const action = form.getAttribute("action");
      if (outsideApp(action)) form.setAttribute("action", `${previewPath}${action}`);
      const submitter = e.submitter;
      const formaction = submitter?.getAttribute("formaction") ?? null;
      if (outsideApp(formaction))
        submitter!.setAttribute("formaction", `${previewPath}${formaction}`);
    },
    true,
  );
}

function showRoutes(doc: Document): void {
  const style = doc.createElement("style");
  style.textContent = routesPageCss;
  doc.head.append(style);
  linkSources(doc);
}

function linkSources(doc: Document): void {
  for (const cell of doc.querySelectorAll("td")) {
    const text = cell.textContent?.trim() ?? "";
    if (/^https?:\/\/\S+:\d+$/.test(text)) cell.replaceChildren();
    const match = /^(\/\S+):(\d+)$/.exec(text);
    if (!match || !(match[1] in files)) continue;
    const link = doc.createElement("a");
    link.href = "#";
    link.textContent = text;
    link.dataset.source = match[0];
    cell.replaceChildren(link);
  }
}
urlInput.addEventListener("input", () => (urlEdited = true));
urlInput.addEventListener("blur", () => {
  if (document.activeElement === urlInput) return;
  if (urlStale) urlInput.value = previewLocation() ?? "";
  urlEdited = urlStale = false;
});
$<HTMLFormElement>("address").addEventListener("submit", (e) => {
  e.preventDefault();
  urlEdited = urlStale = false;
  navigate(urlInput.value);
});
$("reload").onclick = () => preview.contentWindow?.location.reload();
$("back").onclick = () => preview.contentWindow?.history.back();
$("forward").onclick = () => preview.contentWindow?.history.forward();
$("routes").onclick = () => navigate("/trails/info/routes");
$("popout").onclick = () => window.open(`${previewPath}${previewLocation() ?? "/"}`, "_blank");
$("clear").onclick = () => consoleEl.replaceChildren();
$("run").onclick = restartByHand;
$("reset-db").onclick = () =>
  askToConfirm(
    "Reset database",
    "Delete the database and seed it again? Every row you added is lost.",
    "Reset database",
    resetDatabase,
  );
function resetDatabase(): void {
  resetDb = true;
  cookies = {};
  store(COOKIES_KEY, null);
  hinted.clear();
  restart();
}
$("reset-files").onclick = () =>
  askToConfirm(
    "Reset files",
    "Replace every file with the starter's original? Your edits are lost.",
    "Reset files",
    () => resetFiles().catch((e: unknown) => log("error", String(e))),
  );
async function resetFiles(): Promise<void> {
  clearTimeout(restartTimer);
  const app = example;
  const original = await templateFiles();
  if (example !== app) return;
  write({
    ...Object.fromEntries(
      Object.keys(files)
        .filter((path) => !path.startsWith("/public/vite-playground/"))
        .map((path) => [path, null]),
    ),
    ...original,
  });
  open(current in files ? current : Object.keys(files)[0]);
  restart();
}

let asked = 0;
const answers = new Map<number, (data: Record<string, unknown>) => void>();
function ask<T>(type: string, extra: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!runtime?.contentWindow) return reject(new Error("the app is not running"));
    const id = ++asked;
    answers.set(id, (data) => {
      if (typeof data.error === "string") reject(new Error(data.error));
      else resolve(data as T);
    });
    runtime.contentWindow.postMessage({ type, id, ...extra }, location.origin);
  });
}

const history: string[] = [];
let recalled = 0;
const replInput = $<HTMLInputElement>("repl-input");
$<HTMLFormElement>("repl").addEventListener("submit", (e) => {
  e.preventDefault();
  const code = replInput.value.trim();
  if (!code) return;
  history.push(code);
  recalled = history.length;
  replInput.value = "";
  log("input", `› ${code}`);
  consoleEl.scrollTop = consoleEl.scrollHeight;
  ask<{ text: string }>("host:eval", { code }).then(
    ({ text }) => {
      log("result", text);
      if (!$("database").hidden) showDatabase();
    },
    (error: unknown) => {
      log("error", error instanceof Error ? error.message : String(error));
      if (!$("database").hidden) showDatabase();
    },
  );
});
replInput.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  e.preventDefault();
  recalled = Math.max(0, Math.min(history.length, recalled + (e.key === "ArrowUp" ? -1 : 1)));
  replInput.value = history[recalled] ?? "";
});

const INTERNAL_TABLES = new Set([
  "ar_internal_metadata",
  "schema_migrations",
  "sqlar",
  "trails_meta",
]);
let table: string | null = null;
let showSystemTables = false;
function showDatabase(): void {
  refreshDatabase().catch((e: unknown) => log("error", `The database tab failed: ${String(e)}`));
}

async function refreshDatabase(): Promise<void> {
  const view = $("database");
  let tables: Table[];
  try {
    ({ tables } = await ask<{ tables: Table[] }>("host:tables"));
  } catch {
    view.textContent = "The app is not running.";
    return;
  }
  if (!tables.some((t) => t.name === table)) {
    const own = tables.find((t) => !INTERNAL_TABLES.has(t.name)) ?? tables[0];
    table = own?.name ?? null;
  }
  const list = document.createElement("div");
  list.className = "tables";
  const system = tables.filter((t) => INTERNAL_TABLES.has(t.name));
  const shown =
    showSystemTables || INTERNAL_TABLES.has(table ?? "")
      ? tables
      : tables.filter((t) => !INTERNAL_TABLES.has(t.name));
  for (const t of shown) {
    const pick = document.createElement("button");
    pick.textContent = `${t.name} (${t.count})`;
    pick.setAttribute("aria-pressed", String(t.name === table));
    pick.onclick = () => {
      table = t.name;
      showDatabase();
    };
    list.append(pick);
  }
  if (system.length) {
    const toggle = document.createElement("button");
    toggle.className = "system-toggle";
    toggle.textContent = showSystemTables
      ? "Hide system tables"
      : `System tables (${system.length})`;
    toggle.onclick = () => {
      showSystemTables = !showSystemTables;
      if (!showSystemTables && INTERNAL_TABLES.has(table ?? "")) table = null;
      showDatabase();
    };
    list.append(toggle);
  }
  const grid = document.createElement("table");
  if (table) {
    const { rows } = await ask<{ rows: Rows }>("host:rows", { table });
    const head = grid.createTHead().insertRow();
    for (const column of rows.columns) {
      const cell = document.createElement("th");
      cell.textContent = column;
      head.append(cell);
    }
    const body = grid.createTBody();
    for (const values of rows.values) {
      const row = body.insertRow();
      for (const value of values) {
        const cell = row.insertCell();
        const text = value === null ? "NULL" : String(value);
        cell.textContent = text.length > 80 ? `${text.slice(0, 80)}…` : text;
        cell.title = text;
        cell.classList.toggle("null", value === null);
      }
    }
  }
  view.replaceChildren(list, grid);
}

function showTab(name: "console" | "database"): void {
  $("console-view").hidden = name !== "console";
  $("database").hidden = name !== "database";
  $("tab-console").setAttribute("aria-selected", String(name === "console"));
  $("tab-database").setAttribute("aria-selected", String(name === "database"));
  filter.hidden = $("clear").hidden = name !== "console";
  if (name === "database") showDatabase();
}
$("tab-console").onclick = () => showTab("console");
$("tab-database").onclick = () => showTab("database");

const main = document.querySelector("main")!;
const layout: Record<string, number> = stored(LAYOUT_KEY, {});
function applyLayout(): void {
  for (const [name, px] of Object.entries(layout)) main.style.setProperty(`--${name}`, `${px}px`);
}
applyLayout();
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
function resized(name: string, x: number, y: number): number {
  const box = main.getBoundingClientRect();
  if (name === "tree") return clamp(x - box.left, 120, 420);
  if (name === "right") return clamp(box.right - x, 260, box.width - 360);
  return clamp(box.bottom - y, 90, box.height - 140);
}
for (const handle of document.querySelectorAll<HTMLElement>(".resizer")) {
  const name = handle.dataset.resize!;
  handle.tabIndex = 0;
  handle.addEventListener("pointerdown", (e) => {
    handle.setPointerCapture(e.pointerId);
    document.body.classList.add("resizing");
    const move = (m: PointerEvent) => {
      layout[name] = resized(name, m.clientX, m.clientY);
      applyLayout();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener(
      "pointerup",
      () => {
        handle.removeEventListener("pointermove", move);
        document.body.classList.remove("resizing");
        store(LAYOUT_KEY, JSON.stringify(layout));
      },
      { once: true },
    );
  });
  handle.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -16, ArrowUp: -16, ArrowRight: 16, ArrowDown: 16 }[e.key];
    if (!step) return;
    e.preventDefault();
    const box = handle.getBoundingClientRect();
    layout[name] = resized(name, box.left + step, box.top + step);
    applyLayout();
    store(LAYOUT_KEY, JSON.stringify(layout));
  });
}

if (!localStorage.getItem(HINT_KEY) && example === "blog") $("hint").hidden = false;
$("hint-close").onclick = () => {
  $("hint").hidden = true;
  store(HINT_KEY, "1");
};

addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== location.origin || event.source !== runtime?.contentWindow) return;
  const data = event.data as {
    type: string;
    types?: BootedTypes;
    data?: string | Uint8Array | null;
    subject?: string;
    shared?: boolean;
    id?: number;
    level?: string;
    text?: string;
    cookies?: Record<string, string>;
    bytes?: Uint8Array;
    path?: string;
    problems?: Problem[];
    storage?: string;
    isolated?: boolean;
    dropped?: boolean;
    files?: Record<string, string>;
    open?: string | null;
    starter?: string;
  };
  switch (data.type) {
    case "runtime:waiting": {
      const frame = runtime.contentWindow!;
      isolated = data.isolated === true;
      void isolate().then(() => {
        frame.postMessage(
          {
            type: "host:image",
            app: example,
            tmp,
            legacy:
              document.body.dataset.storage === "memory" && mirrored ? { meta: {}, files } : legacy,
            starters: Object.fromEntries(
              Object.entries(EXAMPLES)
                .filter(([id, e]) => e.listed !== false || id === example)
                .map(([id, e]) => [id, e.title]),
            ),
            db: memoryDb,
            reset: resetDb,
            owner,
            cookies,
          },
          location.origin,
        );
        bootReset = resetDb;
        resetDb = false;
      }, console.error);
      break;
    }
    case "console":
      log(data.level!, data.text!);
      if (data.level === "error") shrinkLoading();
      break;
    case "request":
      log("request", data.text!);
      break;
    case "status":
      setStatus(data.text!);
      break;
    case "db":
      memoryDb = data.bytes!;
      if (document.body.dataset.storage === "memory" && owner && !savePending) {
        savePending = true;
        saving = saving
          .then(() => {
            savePending = false;
            return saveDatabase(example, memoryDb);
          })
          .catch((e: unknown) => log("warn", String(e)));
      }
      break;
    case "storage":
      document.body.dataset.storage = data.storage;
      if (data.storage === "memory") {
        log(
          "warn",
          "This browser, or this private window, has no OPFS: the database cannot be saved in place, so it runs in memory.",
        );
      } else if (data.storage === "holder" && owner) {
        log("warn", "Another tab holds this app's database. This tab runs on its copy in memory.");
      } else if (data.storage === "starter" && owner) {
        log(
          "warn",
          "Another tab holds this app's database and did not answer. This tab runs on the starter database in memory.",
        );
      }
      break;
    case "tmp":
      if (data.data == null) delete tmp[data.path!];
      else tmp[data.path!] = data.data;
      if (!data.path!.startsWith("/tmp/letter-opener/")) storeTmp();
      break;
    case "open":
      openMail($("mail"), {
        url: `${previewPath}${data.path!.split("/").map(encodeURIComponent).join("/")}`,
        subject: data.subject!,
        shared: data.shared!,
      });
      break;
    case "files":
      listening = true;
      mirrored = true;
      runtimeStarter = data.starter!;
      mirror(data.files!);
      if (typeChecking) checkTypes();
      {
        const wanted = current || (data.open ?? "").replace(/^\/?/, "/");
        open(wanted in files ? wanted : Object.keys(files).sort()[0]);
        const line = Number(linked.get("line"));
        if (line && current === linked.get("file")) openAt(current, line);
        if (code || !wide.matches) linked.delete("line");
      }
      shrinkLoading();
      flushWrites();
      for (const run of waitingForRuntime.splice(0)) run();
      if (!apps.length) loadApps();
      break;
    case "legacy-moved":
      legacy = null;
      localStorage.removeItem(FILES_KEY);
      saving = saving
        .then(() => saveDatabase(example, null))
        .catch((e: unknown) => log("warn", String(e)));
      break;
    case "schema":
      if (files[data.path!] === data.text) break;
      files[data.path!] = data.text!;
      keepFiles();
      renderTree();
      checkTypes();
      break;
    case "cookies":
      cookies = data.cookies!;
      store(COOKIES_KEY, JSON.stringify(cookies));
      break;
    case "problems":
      problems = data.problems!;
      renderTree();
      renderProblems();
      break;
    case "reply":
      answers.get(data.id!)?.(data);
      answers.delete(data.id!);
      break;
    case "boot-failed":
      settleBoot();
      if (data.dropped && bootReset) resetDb = true;
      if (bootQueued) break;
      if (data.dropped && bootAttempt < BOOT_ATTEMPTS) {
        bootAttempt++;
        log(
          "warn",
          `The browser dropped a request. Starting the app again (attempt ${bootAttempt} of ${BOOT_ATTEMPTS}).`,
        );
        retryTimer = setTimeout(restart, 1000, true);
        break;
      }
      if (editedSinceBoot && bootAttempt < BOOT_ATTEMPTS) {
        bootAttempt++;
        log("system", "— starting again with the edits made while the app was starting —");
        restart(true);
        break;
      }
      bootAttempt = 1;
      setStatus("Boot failed");
      if (waitingForRuntime.length && !listening) {
        waitingForRuntime.length = 0;
        log("warn", "The app did not start, so Fork or Export was not run. Fix it and try again.");
      }
      if (data.text?.includes("there is no app named")) return showSplash();
      $("overlay-text").textContent = data.text ?? "";
      overlay.hidden = false;
      break;
    case "booted":
      settleBoot();
      if (bootQueued) break;
      overlay.hidden = true;
      bootedSession = session;
      bootAttempt = 1;
      {
        const types = data.types!;
        const changed = JSON.stringify(types) !== JSON.stringify(bootedTypes);
        if (changed) bootedTypes = types;
        if (changed || !typeChecking) checkTypes();
      }
      navigate(openRoute ?? previewLocation() ?? (urlInput.value || "/"));
      openRoute = null;
      setTimeout(loaded, 10_000);
      break;
  }
});

let bootQueued = false;
let bootAttempt = 1;
let bootReset = false;
let editedSinceBoot = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let settleBoot = (): void => {};
let booting = Promise.resolve();
function restartByHand(): void {
  if (checker) checkInput = null;
  restart();
}
function restart(retrying = false): void {
  clearTimeout(restartTimer);
  clearTimeout(retryTimer);
  if (!retrying) bootAttempt = 1;
  if (bootQueued) return;
  bootQueued = true;
  const start = (): void => {
    bootQueued = false;
    listening = false;
    boot();
  };
  const timeout = new Promise((r) => setTimeout(r, 60_000));
  const settled = Promise.race([booting, timeout]);
  if (session > 0 && !retrying && statusEl.dataset.state === "busy")
    log("system", "— waiting for the current start to finish before restarting —");
  settled.then(() => writes.settled()).then(start, start);
}

function boot(): void {
  booting = new Promise((resolve) => (settleBoot = resolve));
  session += 1;
  bootReset = false;
  editedSinceBoot = writes.pendingPaths.some(restartsApp);
  log("system", `— starting trails (run ${session}) —`);
  setStatus("Starting…");
  for (const [, fail] of answers) fail({ error: "the app restarted" });
  answers.clear();
  runtime?.remove();
  runtime = document.createElement("iframe");
  runtime.src = `${import.meta.env.BASE_URL}runtime.html?tab=${tabId}&session=${session}`;
  $("runtime-holder").append(runtime);
}

/**
 * Takes this example's Web Lock for as long as the tab is open, so a second
 * tab on the same example finds it held. Answers whether this tab got it.
 */
function holdExample(): Promise<boolean> {
  if (!("locks" in navigator)) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks
      .request(`trails-browser:${example}`, { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        return lock === null ? undefined : new Promise<never>(() => {});
      })
      .catch(() => resolve(true));
  });
}

const appButton = $<HTMLButtonElement>("app-button");
const appMenu = $<HTMLElement>("app-menu");
const appList = $<HTMLElement>("app-list");

function renderApps(): void {
  $("app-name").textContent = appName();
  $<HTMLButtonElement>("delete-app").disabled = !apps.some((a) => a.id !== example);
  const listed = apps.some((a) => a.id === example)
    ? apps
    : [...apps, { id: example, name: appName(), starter: example }];
  appList.replaceChildren(
    ...listed.map((app) => {
      const item = document.createElement("button");
      item.dataset.app = app.id;
      item.textContent = app.name;
      if (app.id === example) item.setAttribute("aria-current", "true");
      item.onclick = () => {
        appMenu.hidePopover();
        if (app.id !== example) switchTo(app.id);
      };
      return item;
    }),
  );
}
renderApps();

appMenu.addEventListener("beforetoggle", (event) => {
  const open = event.newState === "open";
  appButton.setAttribute("aria-expanded", String(open));
  if (!open) return;
  const box = appButton.getBoundingClientRect();
  appMenu.style.top = `${box.bottom + 4}px`;
  appMenu.style.left = `${Math.max(8, box.left)}px`;
});
appMenu.addEventListener("click", (event) => {
  const item = (event.target as Element).closest("button");
  if (item && !item.dataset.app) appMenu.hidePopover();
});

function switchTo(id: string): void {
  setStatus("Starting…");
  window.history.pushState(null, "", `${location.pathname}#app=${id}`);
  reopen();
}

function showSplash(): void {
  opened.leaving = true;
  location.replace(location.pathname);
}

/** Fills the app list from the runtime, which reads the `apps` pool. */
function loadApps(): void {
  ask<{ value: App[] }>("host:apps").then(
    ({ value }) => {
      apps = value;
      renderApps();
      return isolate();
    },
    (e: unknown) => log("warn", `The app list did not load: ${String(e)}`),
  );
}

function appRequest(request: Record<string, unknown>, then: () => void): void {
  ask("host:apps", { request }).then(then, (e: unknown) =>
    log("error", e instanceof Error ? e.message : String(e)),
  );
}

const appDialog = $<HTMLDialogElement>("app-dialog");
const appForm = appDialog.querySelector("form")!;
appForm.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing || !(e.target instanceof HTMLInputElement)) return;
  e.preventDefault();
  appForm.requestSubmit($<HTMLButtonElement>("app-dialog-ok"));
});
const starterChoices = $<HTMLFieldSetElement>("starter-choices");
starterChoices.append(
  ...Object.entries(EXAMPLES).map(([id, e], i) => {
    const choice = document.createElement("label");
    choice.className = "choice";
    const radio = Object.assign(document.createElement("input"), {
      type: "radio",
      name: "starter",
      value: id,
      defaultChecked: i === 0,
    });
    const title = document.createElement("strong");
    title.textContent = e.title;
    const blurb = document.createElement("small");
    blurb.textContent = e.blurb;
    choice.append(radio, title, blurb);
    return choice;
  }),
);

const confirmDialog = $<HTMLDialogElement>("confirm-dialog");
function askToConfirm(title: string, message: string, ok: string, then: () => unknown): void {
  $("confirm-dialog-title").textContent = title;
  $("confirm-dialog-message").textContent = message;
  $("confirm-dialog-ok").textContent = ok;
  confirmDialog.onclose = () => {
    if (confirmDialog.returnValue === "ok") then();
  };
  confirmDialog.returnValue = "";
  confirmDialog.showModal();
}

function askForApp(kind: "new" | "duplicate", then: (fields: FormData) => void): void {
  appForm.reset();
  $("app-dialog-title").textContent = kind === "new" ? "New app" : `Duplicate ${appName()}`;
  $("app-dialog-ok").textContent = kind === "new" ? "Create app" : "Duplicate";
  starterChoices.hidden = kind !== "new";
  $("copy-choices").hidden = kind !== "duplicate";
  const name = appForm.elements.namedItem("name") as HTMLInputElement;
  name.value = kind === "new" ? "" : `${appName()} copy`;
  appDialog.onclose = () => {
    if (appDialog.returnValue === "ok") then(new FormData(appForm));
  };
  appDialog.returnValue = "";
  appDialog.showModal();
  name.select();
}

$("new-app").onclick = () =>
  askForApp("new", (fields) => {
    const name = String(fields.get("name")).trim();
    const starter = String(fields.get("starter"));
    if (!name || !Object.hasOwn(EXAMPLES, starter)) return;
    const id = crypto.randomUUID().slice(0, 8);
    const url = new URL(`${import.meta.env.BASE_URL}images/${starter}.sqlite`, location.href).href;
    appRequest({ op: "create", id, name, starter, url }, () => switchTo(id));
  });
$("duplicate-app").onclick = () =>
  askForApp("duplicate", (fields) => {
    const name = String(fields.get("name")).trim();
    if (!name) return;
    const codeOnly = fields.get("copy") === "code";
    const id = crypto.randomUUID().slice(0, 8);
    afterWrites(() => appRequest({ op: "fork", id, name, codeOnly }, () => switchTo(id)));
  });
$("rename-app").onclick = () => {
  const input = Object.assign(document.createElement("input"), {
    id: "app-name-input",
    value: appName(),
    spellcheck: false,
    autocomplete: "off",
  });
  input.setAttribute("aria-label", "App name");
  let done = false;
  const finish = (save: boolean): void => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    input.replaceWith(appButton);
    appButton.focus();
    if (save && name && name !== appName())
      appRequest({ op: "rename", id: example, name }, loadApps);
  };
  input.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    finish(e.key === "Enter");
  };
  input.onblur = () => finish(true);
  appButton.replaceWith(input);
  input.focus();
  input.select();
};
$("delete-app").onclick = () => {
  const next = apps.find((a) => a.id !== example);
  if (!next) return;
  askToConfirm(
    `Delete ${appName()}`,
    `Delete ${appName()}, its files and its database?`,
    "Delete app",
    () => appRequest({ op: "remove", id: example }, () => switchTo(next.id)),
  );
};

async function start(): Promise<void> {
  setTimeout(shrinkLoading, 30_000);
  if (!("serviceWorker" in navigator)) {
    throw new Error(
      "this browser does not support service workers, and the playground needs one to serve the app (a private window can also turn them off)",
    );
  }
  const ready = await Promise.race([
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((e: unknown) => {
        throw new Error(
          `this browser could not start the playground's service worker: ${e instanceof Error ? e.message : String(e)}`,
        );
      })
      .then(() => navigator.serviceWorker.ready)
      .then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 10_000)),
  ]);
  if (!ready) {
    if (!sessionStorage.getItem("trails-browser:sw-retried")) {
      sessionStorage.setItem("trails-browser:sw-retried", "1");
      location.reload();
      return;
    }
    throw new Error(
      "the playground's service worker did not install; close this tab and open the playground in a new one",
    );
  }
  if (!navigator.serviceWorker.controller) {
    const claimed = new Promise<boolean>((resolve) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(true), {
        once: true,
      });
      setTimeout(() => resolve(false), 2000);
    });
    (await navigator.serviceWorker.ready).active?.postMessage({ type: "sw:claim" });
    if (!(await claimed)) {
      location.reload();
      return;
    }
  }
  sessionStorage.removeItem("trails-browser:sw-retried");
  sessionStorage.removeItem("trails-browser:page-retries");
  precache(wide.matches ? [] : ["assets/editor"]);
  owner = await holdExample();
  if (owner && example === "blog") await migrateLegacyStorage();
  if (owner && Object.hasOwn(EXAMPLES, example)) {
    const saved = stored<Record<string, string> | null>(FILES_KEY, null);
    const db = await loadDatabase(example);
    if (saved || db) {
      legacy = {
        ...(db ? { db } : {}),
        ...(saved ? { files: saved } : {}),
        meta: { name: EXAMPLES[example].title, open: EXAMPLES[example].open },
      };
    }
  }
  if (!owner) {
    log(
      "warn",
      `The ${appName()} app is open in another tab. This tab runs its own copy, and nothing you change here is saved.`,
    );
  }
  tmp = stored(TMP_KEY, {});
  cookies = stored(COOKIES_KEY, {});
  current = linked.get("file") ?? localStorage.getItem(CURRENT_KEY) ?? "";
  if (linked.has("path")) urlInput.value = linked.get("path")!;
  else if (!localStorage.getItem(CURRENT_KEY))
    urlInput.value = Object.hasOwn(EXAMPLES, example) ? EXAMPLES[example].path : "/";
  restart();
  onWiden();
  checkUnchecked();
  shareApp(tabId, () => runtime?.contentWindow);
}

start().catch((e: unknown) => {
  setStatus("Could not start");
  $("overlay-text").textContent = e instanceof Error ? e.message : String(e);
  overlay.hidden = false;
  log("error", String(e));
});
