import { transformKeys } from "@blazetrails/activesupport/hash-utils";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { mergeBang } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { TopLevel, isPlainHash, rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { envUpdate } from "@blazetrails/ruby-compat/process-adapter";
import { Diff } from "./diff.js";
import { Environment } from "./environment.js";
import { Error, MissingKeys } from "./missing-keys.js";
import { FormatError, Parser } from "./parser.js";
import { Command } from "./substitutions/command.js";
import { Variable } from "./substitutions/variable.js";
import { VERSION } from "./version.js";
import "./constants.generated.js";

type Env = Record<string, unknown>;

type Filename = Parameters<typeof File.expandPath>[0];

type Overwrite = Environment["overwrite"];

type Options = { overwrite?: Overwrite; ignore?: boolean | null };

type Payload = { env?: Environment; diff?: Diff };

type Instrumenter = {
  instrument(name: string, payload: Payload, block?: (payload: Payload) => unknown): unknown;
};

function overwrite(...filenames: Filename[]): Env {
  return Dotenv.load(...filenames, { overwrite: true });
}

function overwriteBang(...filenames: Filename[]): Env {
  return Dotenv.load(...filenames, { overwrite: true, ignore: false });
}

export const Dotenv = {
  name: "Dotenv",
  VERSION,
  Error,
  MissingKeys,
  Diff,
  FormatError,
  Parser,
  Environment,
  Substitutions: { name: "Dotenv::Substitutions", Command, Variable },

  instrumenter: null as Instrumenter | null,

  load(...filenames: (Filename | Options)[]): Env {
    const { overwrite = false, ignore = true } =
      isPlainHash(filenames.at(-1)) && !rbObjRespondTo(filenames.at(-1), "toPath")
        ? (filenames.pop() as Options)
        : {};
    return Dotenv.parse(...filenames, { overwrite, ignore }, (env) =>
      Dotenv.instrument("load", { env }, (_payload) => Dotenv.update(env, { overwrite })),
    );
  },

  loadBang(...filenames: Filename[]): Env {
    return Dotenv.load(...filenames, { ignore: false });
  },

  overwrite,
  overload: overwrite,

  overwriteBang,
  overloadBang: overwriteBang,

  parse(...args: (Filename | Options | ((env: Environment) => Env | null))[]): Env {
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
  },

  update(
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
  },

  /** @internal */
  instrument<T>(name: string, payload: Payload = {}, block?: (payload: Payload) => T): T {
    if (Dotenv.instrumenter) {
      return Dotenv.instrumenter.instrument(`${name}.dotenv`, payload, block) as T;
    } else {
      return block?.(payload) as T;
    }
  },
};

export { VERSION, Error, MissingKeys, Diff };

constSet(TopLevel, "Dotenv", Dotenv);
