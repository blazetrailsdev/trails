import { mattrAccessor } from "@blazetrails/activesupport";
import { transformKeys } from "@blazetrails/activesupport/hash-utils";
import { ARRAY_METHOD_TABLE, flatten } from "@blazetrails/ruby-compat/array";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { mergeBang } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { TopLevel, isPlainHash, rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { env as ENV, envReplace, envUpdate } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { Diff } from "./diff.js";
import { Environment } from "./environment.js";
import { Error, MissingKeys } from "./missing-keys.js";
import { Dotenv } from "./namespaces.js";
import { FormatError, Parser } from "./parser.js";
import { Command } from "./substitutions/command.js";
import { Variable } from "./substitutions/variable.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

const SEMAPHORE = new Monitor();

const difference = ARRAY_METHOD_TABLE.difference as <T>(self: T[], other: T[]) => T[];

type Env = Record<string, unknown>;

type Filename = Parameters<typeof File.expandPath>[0];

type Overwrite = Environment["overwrite"];

type Options = { overwrite?: Overwrite; ignore?: boolean | null };

type Payload = { env?: Environment; diff?: Diff };

type Instrumenter = {
  instrument(name: string, payload: Payload, block?: (payload: Payload) => unknown): unknown;
};

declare module "./namespaces.js" {
  interface DotenvNamespace {
    instrumenter: Instrumenter | null;
    /** @internal */
    _diff: Diff | null;
    load: typeof load;
    loadBang: typeof loadBang;
    overwrite: typeof overwrite;
    overload: typeof overload;
    overwriteBang: typeof overwriteBang;
    overloadBang: typeof overloadBang;
    parse: typeof parse;
    save: typeof save;
    restore: typeof restore;
    update: typeof update;
    modify: typeof modify;
    requireKeys: typeof requireKeys;
    /** @internal */
    instrument: typeof instrument;
  }
}

mattrAccessor.call(Dotenv, "instrumenter", { default: Dotenv.instrumenter });

export function load(...filenames: (Filename | Options)[]): Env {
  const { overwrite = false, ignore = true } =
    isPlainHash(filenames.at(-1)) && !rbObjRespondTo(filenames.at(-1), "toPath")
      ? (filenames.pop() as Options)
      : {};
  return Dotenv.parse(...filenames, { overwrite, ignore }, (env) =>
    Dotenv.instrument("load", { env }, (_payload) => Dotenv.update(env, { overwrite })),
  );
}

export function loadBang(...filenames: Filename[]): Env {
  return Dotenv.load(...filenames, { ignore: false });
}

export function overwrite(...filenames: Filename[]): Env {
  return Dotenv.load(...filenames, { overwrite: true });
}
export const overload = overwrite;

export function overwriteBang(...filenames: Filename[]): Env {
  return Dotenv.load(...filenames, { overwrite: true, ignore: false });
}
export const overloadBang = overwriteBang;

export function parse(...args: (Filename | Options | ((env: Environment) => Env | null))[]): Env {
  const block =
    typeof args.at(-1) === "function" ? (args.pop() as (env: Environment) => Env | null) : null;
  const { overwrite = false, ignore = true } =
    isPlainHash(args.at(-1)) && !rbObjRespondTo(args.at(-1), "toPath")
      ? (args.pop() as Options)
      : {};
  let filenames = args as Filename[];
  if (filenames.length === 0) filenames.push(".env");
  if (overwrite != null && overwrite !== false) filenames = [...filenames].reverse();

  return filenames.reduce<Env>((hash, filename) => {
    let env: Environment | Env | null = null;
    try {
      env = new Dotenv.Environment(File.expandPath(filename), { overwrite });
      if (block) env = block(env);
    } catch (e) {
      if (!(e instanceof Errno.ENOENT || e instanceof Errno.EISDIR)) throw e;
      if (ignore == null || ignore === false) throw e;
    }

    return mergeBang<unknown>(hash, env ?? {});
  }, {});
}

export function save(): Diff {
  return Dotenv.instrument("save", {}, (payload) => {
    return (Dotenv._diff = payload.diff = new Dotenv.Diff());
  });
}

export function restore(
  env: Readonly<Env> | null = Dotenv._diff?.a ?? null,
  kwargs: { safe?: boolean | null } = {},
): typeof ENV | null {
  const safe = Object.hasOwn(kwargs, "safe") ? kwargs.safe : Thread.current() === Thread.main;
  if (env == null) return null;

  const diff = new Dotenv.Diff({ b: env });
  if (!diff.isAny()) return null;

  if (safe == null || safe === false) {
    throw new ThreadError(
      "Dotenv.restore is not thread safe. Use `Dotenv.modify { }` to update ENV for the duration " +
        "of the block in a thread safe manner, or call `Dotenv.restore(safe: true)` to ignore " +
        "this error. ",
    );
  }
  return Dotenv.instrument("restore", { diff }, () =>
    envReplace(env as Record<string, string | null | undefined>),
  );
}

export function update(
  env: Env | Map<string, unknown> = {},
  { overwrite = false }: { overwrite?: Overwrite } = {},
): Env {
  return Dotenv.instrument("update", {}, (payload) => {
    const diff = (payload.diff = new Dotenv.Diff({}, () => {
      envUpdate(
        transformKeys(env, (key) => String(key)) as Record<string, string | null>,
        (key, oldValue, newValue) => {
          switch (overwrite) {
            case "warn":
              warn(`Warning: dotenv not overwriting ENV[${rbInspect(key)}]`);
              return oldValue;
            case true:
              return newValue;
            case false:
              return oldValue;
            default:
              throw new ArgumentError(`Invalid value for overwrite: ${rbInspect(overwrite)}`);
          }
        },
      );
    }));
    return diff.env;
  });
}

/** @inventedArm if — PERMANENT */
export function modify<T>(
  env: Env | Map<string, unknown> | (() => T | Promise<T>) = {},
  block: (() => T | Promise<T>) | null = null,
): T | Promise<T> {
  if (typeof env === "function") [env, block] = [{}, env];
  return SEMAPHORE.synchronize(() => {
    const diff = new Dotenv.Diff();
    let deferred = false;
    try {
      Dotenv.update(env, { overwrite: true });
      const result = block!();
      if (typeof (result as PromiseLike<unknown> | null)?.then === "function") {
        deferred = true;
        return Promise.resolve(result).finally(() => {
          Dotenv.restore(diff.a, { safe: true });
        });
      }
      return result;
    } finally {
      if (!deferred) Dotenv.restore(diff.a, { safe: true });
    }
  });
}

export function requireKeys(...keys: (string | readonly unknown[])[]): null {
  const missingKeys = difference(flatten(keys) as string[], Object.keys(ENV));
  if (missingKeys.length === 0) return null;
  throw new Dotenv.MissingKeys(missingKeys);
}

/** @internal */
export function instrument<T>(
  name: string,
  payload: Payload = {},
  block?: (payload: Payload) => T,
): T {
  if (Dotenv.instrumenter) {
    return Dotenv.instrumenter.instrument(`${name}.dotenv`, payload, block) as T;
  } else {
    return block?.(payload) as T;
  }
}

Object.assign(Dotenv, {
  VERSION,
  Error,
  MissingKeys,
  Diff,
  FormatError,
  Parser,
  Environment,
  Substitutions: { name: "Dotenv::Substitutions", Command, Variable },
  load,
  loadBang,
  overwrite,
  overload,
  overwriteBang,
  overloadBang,
  parse,
  save,
  restore,
  update,
  modify,
  requireKeys,
  instrument,
});

export { Dotenv, VERSION, Error, MissingKeys, Diff };

constSet(TopLevel, "Dotenv", Dotenv);

import "./trails.js";
