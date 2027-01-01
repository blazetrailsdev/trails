import { NameError } from "./name-error.js";
import { checkArity, rbCheckStringType } from "./string/support.js";
import { isSymbol, symbolToS } from "./symbol.js";
import { TypeError } from "./type-error.js";
import { FL_SINGLETON, rbCClass, rbInspect, rbObjClass, rbObjClassname, rtest } from "./object.js";
import { methodOwner } from "./include.js";
import { syncBuiltinLoader } from "./fs-adapter.js";

/**
 * Ruby core `Method` (`vendor/ruby/v3.3.11/proc.c:1657` `mnew_missing` builds the
 * `method_missing`-backed kind): a method bound to its receiver.
 *
 * @noRailsEquivalent PERMANENT
 */
export class Method {
  readonly #receiver: unknown;
  readonly #name: string;
  readonly #func: (...args: unknown[]) => unknown;

  /**
   * `mnew_internal` (`vendor/ruby/v3.3.11/proc.c:1689`): the receiver, name and body a
   * `Method` binds.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(receiver: unknown, name: string, func: (...args: unknown[]) => unknown) {
    this.#receiver = receiver;
    this.#name = name;
    this.#func = func;
  }

  /**
   * `Method#call` (`vendor/ruby/v3.3.11/proc.c:2500` `rb_method_call`).
   *
   * @noRailsEquivalent PERMANENT
   */
  call(...args: unknown[]): unknown {
    return this.#func.apply(this.#receiver, args);
  }

  /**
   * `Method#===` (`vendor/ruby/v3.3.11/proc.c:4347`): `call`, read with Ruby truthiness.
   *
   * @noRailsEquivalent PERMANENT
   */
  caseEquals(...args: unknown[]): boolean {
    return rtest(this.call(...args));
  }

  /**
   * `Method#receiver` (`vendor/ruby/v3.3.11/proc.c:1923` `method_receiver`).
   *
   * @noRailsEquivalent PERMANENT
   */
  receiver(): unknown {
    return this.#receiver;
  }

  /**
   * `Method#name` (`vendor/ruby/v3.3.11/proc.c:1939` `method_name`).
   *
   * @noRailsEquivalent PERMANENT
   */
  name(): string {
    return this.#name;
  }

  /**
   * `Method#owner` (`vendor/ruby/v3.3.11/proc.c:1988` `method_owner`): the class or
   * module that defines the method. A class's own static stands for a method
   * of its singleton class, and is owned by the class.
   *
   * @noRailsEquivalent PERMANENT
   */
  owner(): object {
    return methodOwner(Object(this.#receiver) as object, this.#name) ?? rbObjClass(this.#receiver);
  }

  /**
   * `Method#arity` (`vendor/ruby/v3.3.11/proc.c:2872` `method_arity`, over
   * `method_def_arity` at `:2808`): the required count when it is also the
   * maximum, else `-min-1`.
   *
   * @noRailsEquivalent PERMANENT
   */
  arity(): number {
    return rbProcArity(this.#func);
  }

  /**
   * `Method#parameters` (`vendor/ruby/v3.3.11/proc.c:3103` `rb_method_parameters`,
   * over `rb_iseq_parameters` at `iseq.c:3334`): a `[type, name]` pair per
   * parameter, `:req`, `:opt`, `:rest`, `:key`, `:keyreq` or `:keyrest`, each a
   * Symbol. See {@link rbIseqParameters} for how keywords are read.
   *
   * @noRailsEquivalent PERMANENT
   */
  parameters(): ([string] | [string, string])[] {
    return rbIseqParameters(this.#func);
  }

  /**
   * `Method#source_location` (`vendor/ruby/v3.3.11/proc.c:3015` `rb_method_location`):
   * `[path, first_lineno]`, or `nil` for a native body. See {@link iseqLocation}.
   *
   * @noRailsEquivalent PERMANENT
   */
  sourceLocation(): [string, number] | null {
    return iseqLocation(this.#func);
  }
}

interface InspectorSession {
  connect(): void;
  disconnect(): void;
  on(
    event: "Debugger.scriptParsed",
    listener: (message: {
      params: { scriptId: string; url: string; sourceMapURL?: string };
    }) => void,
  ): void;
  post(method: "Debugger.enable"): void;
  post(
    method: "Runtime.evaluate",
    params: { expression: string },
    callback: (error: unknown, result?: { result: { objectId: string } }) => void,
  ): void;
  post(
    method: "Runtime.getProperties",
    params: { objectId: string },
    callback: (
      error: unknown,
      result?: { internalProperties?: { name: string; value?: { value?: unknown } }[] },
    ) => void,
  ): void;
}

interface SourceMap {
  findEntry(
    line: number,
    column: number,
  ): object | { originalSource: string; originalLine: number };
}

interface Script {
  file: string;
  map: SourceMap | null;
}

const locations = new WeakMap<object, [string, number] | null>();

let ownDirectory: string | undefined;

/** @perf 100x — PERMANENT */
const scripts = new Map<string, Script | null>();

/**
 * `iseq_location` (`vendor/ruby/v3.3.11/proc.c:1355`): the path and first line
 * {@link iseqLocationSetup} gave the body, else the ones the engine compiled it
 * from, read back through its source map. `nil` for a native function, for one
 * of ruby-compat's own (MRI's are C functions, which have no location), and on a
 * platform with no `node:inspector`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function iseqLocation(iseq: object): [string, number] | null {
  const known = locations.get(iseq);
  if (known !== undefined) return known;

  const builtin = syncBuiltinLoader();
  const inspector = builtin?.("node:inspector") as
    { Session: new () => InspectorSession } | undefined;
  if (!builtin || !inspector) return null;

  const holder = globalThis as unknown as Record<string, unknown>;
  let position: { scriptId: string; lineNumber: number; columnNumber: number } | undefined;
  let parsed: { url: string; sourceMapURL?: string } | undefined;
  let session: InspectorSession;
  try {
    session = new inspector.Session();
    session.connect();
  } catch {
    return null;
  }
  try {
    holder.__rubyCompatIseq = iseq;
    session.post(
      "Runtime.evaluate",
      { expression: "globalThis.__rubyCompatIseq" },
      (_error, evaluated) => {
        if (!evaluated) return;
        session.post(
          "Runtime.getProperties",
          { objectId: evaluated.result.objectId },
          (_error, properties) => {
            position = properties?.internalProperties?.find(
              ({ name }) => name === "[[FunctionLocation]]",
            )?.value?.value as typeof position;
          },
        );
      },
    );
    if (position && !scripts.has(position.scriptId)) {
      const { scriptId } = position;
      session.on("Debugger.scriptParsed", ({ params }) => {
        if (params.scriptId === scriptId) parsed = params;
      });
      session.post("Debugger.enable");
    }
  } finally {
    delete holder.__rubyCompatIseq;
    session.disconnect();
  }

  if (!position) return null;
  const { dirname, resolve } = builtin("node:path") as {
    dirname(path: string): string;
    resolve(...paths: string[]): string;
  };
  if (!scripts.has(position.scriptId)) {
    let script: Script | null = null;
    if (parsed?.url) {
      const { fileURLToPath } = builtin("node:url") as { fileURLToPath(url: string): string };
      const { existsSync, readFileSync } = builtin("node:fs") as {
        existsSync(path: string): boolean;
        readFileSync(path: string, encoding: "utf8"): string;
      };
      const { SourceMap } = builtin("node:module") as {
        SourceMap: new (payload: unknown) => SourceMap;
      };

      const file = parsed.url.startsWith("file://") ? fileURLToPath(parsed.url) : parsed.url;
      let map: string | undefined;
      const inline = /^data:[^,]*;base64,(.*)$/s.exec(parsed.sourceMapURL ?? "");
      if (inline) {
        map = new TextDecoder().decode(Uint8Array.from(atob(inline[1]), (c) => c.charCodeAt(0)));
      } else if (parsed.sourceMapURL) {
        const path = resolve(dirname(file), decodeURIComponent(parsed.sourceMapURL));
        if (existsSync(path)) map = readFileSync(path, "utf8");
      }
      script = { file, map: map === undefined ? null : new SourceMap(JSON.parse(map)) };
    }
    scripts.set(position.scriptId, script);
  }
  const script = scripts.get(position.scriptId);
  let location: [string, number] | null = null;
  if (script) {
    location = [script.file, position.lineNumber + 1];
    const entry = script.map?.findEntry(position.lineNumber, position.columnNumber);
    if (entry && "originalSource" in entry) {
      const source = entry.originalSource.replace(/^file:\/\//, "");
      location = [resolve(dirname(script.file), source), entry.originalLine + 1];
    }
    if (iseq === iseqLocation) return location;

    ownDirectory ??= iseqLocation(iseqLocation)?.[0].replace(/[^/\\]*$/, "");
    if (ownDirectory && location[0].startsWith(ownDirectory)) location = null;
  }
  locations.set(iseq, location);
  return location;
}

/**
 * `Proc#source_location` (`vendor/ruby/v3.3.11/proc.c:1382` `rb_proc_location`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbProcLocation(self: (...args: never[]) => unknown): [string, number] | null {
  return iseqLocation(self);
}

/**
 * `iseq_location_setup` (`vendor/ruby/v3.3.11/iseq.c:550`): the `path` and
 * `first_lineno` of a body, which a JS function does not expose by itself.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function iseqLocationSetup(
  iseq: (...args: never[]) => unknown,
  path: string,
  firstLineno: number,
): void {
  locations.set(iseq, [path, firstLineno]);
}

/**
 * `Kernel#method` (`vendor/ruby/v3.3.11/proc.c:2079` `rb_obj_method`, over `obj_method`
 * at `:2025`): the receiver's own method, else a `method_missing`-backed one
 * when `respond_to_missing?` answers for the name (`mnew_missing_by_name`,
 * `:1680`), else `rb_method_name_error`'s `NameError` (`:1996`). The name is
 * a Symbol (`":name"`) or a String, as `rb_check_id`
 * (`vendor/ruby/v3.3.11/symbol.c:1096`) takes it.
 *
 * @inventedArm if — PERMANENT
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjMethod(obj: unknown, vid: unknown): Method {
  const name = typeof vid === "symbol" ? `:${vid.description}` : rbCheckStringType(vid);
  if (name === null) throw new TypeError(`${rbInspect(vid)} is not a symbol nor a string`);
  const id = isSymbol(name) ? symbolToS(name) : name;
  for (let o: object | null = Object(obj); o; o = Object.getPrototypeOf(o) as object | null) {
    const entry = Object.getOwnPropertyDescriptor(o, id);
    if (entry && typeof entry.value === "function") {
      return new Method(obj, id, entry.value as (...args: unknown[]) => unknown);
    }
    if (entry?.get) return new Method(obj, id, entry.get as (...args: unknown[]) => unknown);
    if (entry) break;
  }
  if (id === "new" && rbObjClass(obj) === rbCClass) {
    const klass = obj as new (...args: unknown[]) => unknown;
    return new Method(obj, id, (...args) => new klass(...args));
  }
  const target = obj as {
    respondToMissing?: (method: string, includePrivate: boolean) => unknown;
    methodMissing?: (method: string, ...args: unknown[]) => unknown;
  };
  const found = target.respondToMissing?.(id, false);
  if (found != null && found !== false) {
    return new Method(obj, id, (...args) => target.methodMissing!(id, ...args));
  }
  throw new NameError(`undefined method '${id}' for an instance of ${rbObjClassname(obj)}`, id, {
    receiver: obj,
  });
}

/**
 * `class_instance_method_list` (`vendor/ruby/v3.3.11/class.c:1818`) for an
 * object: its singleton methods, its class's, then every ancestor's while
 * `recur` is set. A function entry is listed, and an accessor as `name` /
 * `name=`, as `rb_attr` (`vendor/ruby/v3.3.11/vm_method.c:1892-1895`) adds it.
 * A JS entry carries no visibility (docs/porting/visibility.md, "Method visibility is compile-time only").
 */
function classInstanceMethodList(obj: unknown, recur: boolean): string[] {
  const list = new Set<string>();
  for (let mod: object | null = Object(obj); mod; mod = Object.getPrototypeOf(mod)) {
    for (const mid of Object.getOwnPropertyNames(mod)) {
      const me = Object.getOwnPropertyDescriptor(mod, mid)!;
      if (mid === "constructor" || mid === "__proto__") continue;
      if (typeof me.value === "function") list.add(mid);
      if (me.get) list.add(mid);
      if (me.set) list.add(`${mid}=`);
    }
    const particularClass = mod === obj || Object.hasOwn(mod, FL_SINGLETON);
    if (!recur && !particularClass) break;
  }
  return [...list];
}

/**
 * `Object#methods` (`vendor/ruby/v3.3.11/class.c:1993` `rb_obj_methods`): the
 * names of the receiver's methods. A JS entry carries no visibility, so it is
 * also `public_methods`, and a false `recur` lists the singleton's and its own
 * class's alone, as `public_methods(false)` does (`class.c:2042`).
 *
 * @inventedArm if — PERMANENT
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjMethods(obj: unknown, recur = true): string[] {
  return classInstanceMethodList(obj, recur);
}

/**
 * `Proc#arity` (`proc_arity`, `vendor/ruby/v3.3.11/proc.c:1062`, over
 * `rb_proc_arity` at `:1120`). A JS function is a lambda, so it answers the
 * required count when that is also the maximum, else `-min-1`; any other
 * receiver, and a function with its own `arity`, answers that.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbProcArity(proc: unknown): number {
  if (typeof proc !== "function" || Object.hasOwn(proc, "arity"))
    return (proc as { arity(): number }).arity();
  const [min, max] = rbIseqMinMaxArity(proc as (...args: never[]) => unknown);
  return min === max ? min : -min - 1;
}

/**
 * `rb_iseq_min_max_arity` (`vendor/ruby/v3.3.11/proc.c:1069`): a body's
 * `[min, max]` argument counts, `max` `Infinity` for `UNLIMITED_ARGUMENTS`
 * once a rest parameter appears. JS `Function#length` stops counting at the
 * first default, so `(gid)` and `(gid, options = {})` both report 1; the
 * parameter list is read from the function's source instead.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIseqMinMaxArity(func: (...args: never[]) => unknown): [number, number] {
  const params = rbIseqParameters(func);
  const positional = params.filter(([type]) => !type.startsWith(":key"));
  const kw = positional.length !== params.length;
  const rest = positional.some(([type]) => type === ":rest");
  const keyreq = params.some(([type]) => type === ":keyreq");
  const min = positional.filter(([type]) => type === ":req").length + (keyreq ? 1 : 0);
  const max = rest ? Infinity : positional.length + (kw ? 1 : 0);
  return [min, max];
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _constructorStart(src: string): number {
  let depth = 0;
  const token =
    /\/\/[^\n]*|\/\*[^]*?\*\/|"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|`(?:\\[^]|[^`\\])*`|(?<=[(,=:[!&|?{};\n]\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/|[()[\]{}]|(?<![\w$.#])constructor(?=\s*\()/g;
  for (const { 0: text, index } of src.matchAll(token)) {
    if (text === "constructor") {
      if (depth === 1) return index;
    } else if ("([{".includes(text)) depth++;
    else if (")]}".includes(text)) depth--;
  }
  return -1;
}

/**
 * `rb_iseq_parameters` (`vendor/ruby/v3.3.11/iseq.c:3334`): a `[type, name]`
 * pair per parameter, `:req`, `:opt`, `:rest`, `:key` or `:keyreq`, each a
 * Symbol, read here from the function's source. A trailing destructured object,
 * trails' kwargs idiom, answers its keys as keywords: `:key` with a default,
 * `:keyreq` without, `:keyrest` for a `...rest` member, each named by its key.
 * One without a default whose keys all have defaults stays a `:req`
 * positional, because JS requires the argument and no Ruby keyword shape
 * does. Any other destructured parameter has no name and answers its type
 * alone. A native or bound function has no source to read, so its `length`
 * required parameters stand for it, as `rb_unnamed_parameters`
 * (`vendor/ruby/v3.3.11/proc.c:1388`) does for a C function. A class answers
 * its constructor's parameters, or its superclass's where it declares none.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIseqParameters(
  iseq: ((...args: never[]) => unknown) | (abstract new (...args: never[]) => unknown),
): ([string] | [string, string])[] {
  let src = Function.prototype.toString.call(iseq);
  if (/^class\b/.test(src)) {
    const start = _constructorStart(src);
    if (start === -1) {
      const superclass = Object.getPrototypeOf(iseq) as typeof iseq;
      return superclass === Function.prototype ? [] : rbIseqParameters(superclass);
    }
    src = src.slice(start);
  }
  if (/\{\s*\[native code\]\s*\}$/.test(src)) {
    return Array.from({ length: iseq.length }, (): [string] => [":req"]);
  }
  const open = src.indexOf("(");
  const arrow = src.indexOf("=>");
  if (arrow !== -1 && (open === -1 || arrow < open)) {
    const lead = src
      .slice(0, arrow)
      .replace(/^async\s+/, "")
      .trim();
    return lead === "" ? [] : /^[A-Za-z_$][\w$]*$/.test(lead) ? [[":req", `:${lead}`]] : [[":req"]];
  }
  let depth = 0;
  let current = "";
  let optional = false;
  let key = "";
  let keys: string[] = [];
  const params: { text: string; optional: boolean; keys: string[] }[] = [];
  for (let i = open + 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const start = i;
      for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === "\\") i++;
      current += src.slice(start, i + 1);
      key += src.slice(start, i + 1);
      continue;
    }
    if (ch === "/" && (src[i + 1] === "/" || src[i + 1] === "*")) {
      const close = src.indexOf(src[i + 1] === "/" ? "\n" : "*/", i + 2);
      i = close === -1 ? src.length : src[i + 1] === "/" ? close : close + 1;
      continue;
    }
    if (depth >= 1 && current.trimStart().startsWith("{")) {
      if (depth === 1 && (ch === "," || ch === "}")) {
        if (key.trim() !== "") keys.push(key.trim());
        key = "";
      } else key += ch;
    }
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) {
      if (depth === 0) break;
      depth--;
    } else if (depth === 0 && ch === ",") {
      params.push({ text: current.trim(), optional, keys });
      current = "";
      optional = false;
      keys = [];
      key = "";
      continue;
    } else if (depth === 0 && ch === "=") optional = true;
    current += ch;
  }
  if (current.trim() !== "") params.push({ text: current.trim(), optional, keys });
  const last = params.at(-1);
  const keyword = (k: string): [string, string] => {
    if (k.startsWith("...")) return [":keyrest", `:${k.slice(3).trim()}`];
    const m = /^([A-Za-z_$][\w$]*)\s*(?::\s*[A-Za-z_$][\w$]*\s*)?(=)?/.exec(k);
    return [m?.[2] === undefined ? ":keyreq" : ":key", `:${m?.[1] ?? ""}`];
  };
  const kwargs = last !== undefined && last.text.startsWith("{") ? last.keys.map(keyword) : [];
  if (kwargs.length > 0 && !last!.optional && kwargs.every(([type]) => type === ":key")) {
    kwargs.length = 0;
  } else if (kwargs.length > 0) params.pop();
  return [
    ...params.map((p): [string] | [string, string] => {
      const type = p.text.startsWith("...") ? ":rest" : p.optional ? ":opt" : ":req";
      const name = /^(?:\.\.\.)?([A-Za-z_$][\w$]*)/.exec(p.text)?.[1];
      return name === undefined ? [type] : [type, `:${name}`];
    }),
    ...kwargs,
  ];
}

/**
 * `argument_arity_error` (`vendor/ruby/v3.3.11/vm_args.c:800`), raised where
 * `setup_parameters_complex` finds `argc` outside the callee's range. JS never
 * checks call arity (a missing argument is `undefined`, an extra one is
 * dropped), so a caller whose Ruby body rescues that `ArgumentError` checks
 * the body's parameter list before sending. `raise_argument_error` (`:777`)
 * takes the backtrace at the call, so the error's begins at this function's
 * caller. A caller that also passes keywords sets `keywords` and counts its
 * positional arguments alone, as `given_argc` does (`:530`), and the message
 * then names the required ones. A callee that declares no keywords takes them
 * as one more positional Hash (`:533-537`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbCheckArity(
  method: (...args: never[]) => unknown,
  argc: number,
  keywords = false,
): void {
  let [min, max] = rbIseqMinMaxArity(method);
  const kw = keywords ? rbIseqParameters(method).filter(([type]) => type.startsWith(":key")) : [];
  const required = kw.filter(([type]) => type === ":keyreq").map(([, name]) => name!.slice(1));
  if (required.length > 0) min--;
  if (kw.length > 0) max--;
  else if (keywords) argc++;
  try {
    checkArity(argc, min, max);
  } catch (exc) {
    if (required.length > 0) {
      const { message } = exc as Error;
      const plural = required.length === 1 ? "" : "s";
      (exc as Error).message =
        `${message.slice(0, -1)}; required keyword${plural}: ${required.join(", ")})`;
    }
    (Error as { captureStackTrace?: (exc: object, fn: unknown) => void }).captureStackTrace?.(
      exc as object,
      rbCheckArity,
    );
    throw exc;
  }
}
