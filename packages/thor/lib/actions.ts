import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { aryDelete } from "@blazetrails/ruby-compat/array";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { fetch, Hash, hashDelete, mergeBang, block } from "@blazetrails/ruby-compat/hash";
import { extend, included, rbCallSuper, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import {
  rbModAttrReader,
  rbModAttrWriter,
  rbInspect,
  rbObjIvarGet,
  rtest,
  toS,
} from "@blazetrails/ruby-compat/object";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import type { Process } from "@blazetrails/ruby-compat/process";
import { abort } from "@blazetrails/ruby-compat/process-adapter";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { URI } from "@blazetrails/ruby-compat/uri";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { addFile, createFile } from "./actions/create-file.js";
import { addLink, createLink } from "./actions/create-link.js";
import { directory } from "./actions/directory.js";
import { emptyDirectory } from "./actions/empty-directory.js";
import {
  appendFile,
  appendToFile,
  capture,
  chmod,
  commentLines,
  concat,
  copyFile,
  get,
  gsubFile,
  gsubFileBang,
  injectIntoClass,
  injectIntoModule,
  linkFile,
  prependFile,
  prependToFile,
  removeDir,
  outputBuffer,
  removeFile,
  setOutputBuffer,
  template,
  uncommentLines,
  withOutputBuffer,
} from "./actions/file-manipulation.js";
import {
  injectIntoFile,
  injectIntoFileBang,
  insertIntoFile,
  insertIntoFileBang,
} from "./actions/inject-into-file.js";
import { TEMPLATE_EXTNAME } from "./base.js";
import { Error } from "./error.js";
import { Options } from "./parser/options.js";
import type { Basic } from "./shell/basic.js";
import { rubyCommand } from "./util.js";

export interface ActionsClassHost {
  name: string;
  baseclass(): unknown;
  fromSuperclass(method: string, defaultValue?: unknown): unknown;
  /** @internal */
  _sourcePaths?: string[];
  /** @internal */
  _sourceRoot?: string | null;
  sourcePaths(): string[];
  sourceRoot(path?: string | null): string | null | undefined | Promise<string | null | undefined>;
  classOption(name: string, options?: Record<string, unknown>): unknown;
}

type InsideBlock<T> = (destinationRoot: string) => T | Promise<T>;

export interface ActionsHost {
  behavior: string;
  /** @internal */
  _destinationStack: string[];
  destinationRoot: string;
  options: { force?: unknown; pretend?: unknown; quiet?: unknown; skip?: unknown };
  shell: Basic;
  sayStatus(status: unknown, message: unknown, logStatus?: unknown): void;
  inside: typeof inside;
  action: typeof action;
  /** @internal */
  _cleanupOptionsAndSet(options: unknown[] | Record<string, unknown>, key: string): void;
  /** @internal */
  _sourcePaths?: string[];
  sourcePaths(): Promise<string[]>;
  findInSourcePaths(file: string): Promise<string>;
  relativeToOriginalDestinationRoot(path: string, removeDot?: boolean): string;
  run: typeof run;
}

type RunConfig = {
  with?: unknown;
  verbose?: unknown;
  pretend?: unknown;
  env?: Record<string, string | null> | null;
  capture?: unknown;
  abortOnFailure?: unknown;
};

type ActionsClass = ActionsClassHost & { sourcePathsForSearch(): Promise<string[]> };

export const ClassMethods = {
  sourcePaths(this: ActionsClassHost): string[] {
    return (this._sourcePaths = (rbObjIvarGet(this, "@_source_paths") as string[] | null) || []);
  },

  sourceRoot(this: ActionsClassHost, path: string | null = null): string | null {
    if (path != null) this._sourceRoot = path;
    return (this._sourceRoot = (rbObjIvarGet(this, "@_source_root") as string | null) ?? null);
  },

  async sourcePathsForSearch(this: ActionsClassHost): Promise<string[]> {
    let paths: string[] = [];
    paths = paths.concat(this.sourcePaths());
    if ((await this.sourceRoot()) != null) paths.push((await this.sourceRoot())!);
    paths = paths.concat(this.fromSuperclass("sourcePaths", []) as string[]);
    return paths;
  },

  addRuntimeOptionsBang(this: ActionsClassHost): void {
    this.classOption("force", {
      type: "boolean",
      aliases: "-f",
      group: "runtime",
      desc: "Overwrite files that already exist",
    });

    this.classOption("pretend", {
      type: "boolean",
      aliases: "-p",
      group: "runtime",
      desc: "Run but do not make any changes",
    });

    this.classOption("quiet", {
      type: "boolean",
      aliases: "-q",
      group: "runtime",
      desc: "Suppress status output",
    });

    this.classOption("skip", {
      type: "boolean",
      aliases: "-s",
      group: "runtime",
      desc: "Skip files that already exist",
    });
  },
};

export function action(
  this: Pick<ActionsHost, "behavior">,
  instance: { revokeBang(): unknown; invokeBang(): unknown },
): unknown {
  if (this.behavior === "revoke") {
    return instance.revokeBang();
  } else {
    return instance.invokeBang();
  }
}

function destinationRoot(this: ActionsHost): string {
  return this._destinationStack[this._destinationStack.length - 1];
}

function setDestinationRoot(this: ActionsHost, root: string | null | undefined): void {
  this._destinationStack ||= [];
  this._destinationStack[0] = File.expandPath(root || "");
}

export function relativeToOriginalDestinationRoot(
  this: Pick<ActionsHost, "_destinationStack">,
  path: string,
  removeDot: boolean = true,
): string {
  const root = this._destinationStack[0];
  if (
    path.startsWith(root) &&
    [File.SEPARATOR, File.ALT_SEPARATOR, null, ""].includes(
      path.slice(root.length, root.length + 1),
    )
  ) {
    path = "." + path.slice(root.length);
    return removeDot ? path.slice(2) : path;
  } else {
    return path;
  }
}

export async function sourcePaths(this: Pick<ActionsHost, "_sourcePaths">): Promise<string[]> {
  return (this._sourcePaths ??= await (
    this.constructor as unknown as ActionsClass
  ).sourcePathsForSearch());
}

export async function findInSourcePaths(
  this: Pick<ActionsHost, "destinationRoot" | "sourcePaths" | "relativeToOriginalDestinationRoot">,
  file: string,
): Promise<string> {
  const possibleFiles = [file, file + TEMPLATE_EXTNAME];
  const relativeRoot = this.relativeToOriginalDestinationRoot(this.destinationRoot, false);

  for (const source of await this.sourcePaths()) {
    for (const f of possibleFiles) {
      const sourceFile = File.expandPath(f, File.join(source, relativeRoot));
      if (await File.isExistAsync(sourceFile)) return sourceFile;
    }
  }

  let message = `Could not find ${rbInspect(file)} in any of your source paths. `;

  const klass = this.constructor as unknown as ActionsClass;
  if ((await klass.sourceRoot()) == null) {
    message += `Please invoke ${klass.name}.source_root(PATH) with the PATH containing your templates. `;
  }

  message +=
    (await this.sourcePaths()).length === 0
      ? "Currently you have no source paths."
      : `Your current source paths are: \n${(await this.sourcePaths()).join("\n")}`;

  throw new Error(message);
}

export async function inside<T>(
  this: ActionsHost,
  dir: string = "",
  config: { verbose?: unknown } = {},
  block: InsideBlock<T>,
): Promise<T> {
  const verbose = Object.hasOwn(config, "verbose") ? config.verbose : false;
  const pretend = this.options["pretend"];

  this.sayStatus("inside", dir, verbose);
  if (rtest(verbose)) this.shell.padding += 1;
  this._destinationStack.push(File.expandPath(dir, this.destinationRoot));

  if (!(await File.isExistAsync(this.destinationRoot)) && !rtest(pretend)) {
    await FileUtils.mkdirPAsync(this.destinationRoot);
  }

  let result: T | null = null;
  if (rtest(pretend)) {
    result = await (block.length === 1 ? block(this.destinationRoot) : (block as () => T)());
  } else {
    await FileUtils.cd(this.destinationRoot, async () => {
      result = await (block.length === 1 ? block(this.destinationRoot) : (block as () => T)());
    });
  }

  this._destinationStack.pop();
  if (rtest(verbose)) this.shell.padding -= 1;
  return result as T;
}

export function inRoot<T>(this: ActionsHost, block: () => T | Promise<T>): Promise<T> {
  return this.inside(this._destinationStack[0], {}, () => block());
}

let applied = 0;

export async function apply(
  this: Pick<ActionsHost, "findInSourcePaths" | "sayStatus" | "shell">,
  path: string,
  config: { verbose?: unknown } = {},
): Promise<void> {
  const verbose = fetch(config, "verbose", true);
  const isUri = /^https?:\/\//m.test(path);
  if (!isUri) path = await this.findInSourcePaths(path);

  this.sayStatus("apply", path, verbose);
  if (rtest(verbose)) this.shell.padding += 1;

  let url: string;
  if (isUri) {
    const contents = (await URI.open(
      path,
      { Accept: "application/x-thor-template" },
      block((io: { read(): unknown }) => io.read()),
    )) as string;
    url = `data:text/javascript,${encodeURIComponent(contents)}#${(applied += 1)}`;
  } else {
    url = `${getPath().pathToFileURL!(path).href}?${(applied += 1)}`;
  }

  await (await import(url)).default.call(this, this);
  if (rtest(verbose)) this.shell.padding -= 1;
}

export async function run(
  this: Pick<
    ActionsHost,
    "behavior" | "destinationRoot" | "options" | "relativeToOriginalDestinationRoot" | "sayStatus"
  >,
  command: unknown,
  config: RunConfig = {},
): Promise<string | boolean | null | undefined> {
  if (this.behavior !== "invoke") return;

  const destination = this.relativeToOriginalDestinationRoot(this.destinationRoot, false);
  let desc = `${toS(command)} from ${rbInspect(destination)}`;

  if (rtest(config.with)) {
    desc = `${File.basename(isSymbol(config.with) ? symbolToS(config.with) : toS(config.with))} ${desc}`;
    command = `${isSymbol(config.with) ? symbolToS(config.with) : toS(config.with)} ${toS(command)}`;
  }

  this.sayStatus("run", desc, Object.hasOwn(config, "verbose") ? config.verbose : true);

  if (rtest(this.options["pretend"])) return;

  let envSplat: [Record<string, string | null>] | undefined;
  if (rtest(config.env)) envSplat = [config.env];

  let result: string | boolean | null;
  let success: boolean | null;
  if (rtest(config.capture)) {
    let status: InstanceType<typeof Process.Status>;
    [result, status] = await Open3.capture2e(
      ...([...(envSplat ?? []), toS(command)] as Parameters<typeof Open3.capture2e>),
    );
    success = status.isSuccess();
  } else {
    result = await rbFSystem(
      ...([...(envSplat ?? []), toS(command)] as Parameters<typeof rbFSystem>),
    );
    success = result;
  }

  if (
    !rtest(success) &&
    rtest(
      Object.hasOwn(config, "abortOnFailure")
        ? config.abortOnFailure
        : (this.constructor as unknown as { isExitOnFailure(): boolean }).isExitOnFailure(),
    )
  ) {
    abort();
  }

  return result;
}

export async function runRubyScript(
  this: ActionsHost,
  command: unknown,
  config: RunConfig = {},
): Promise<string | boolean | null | undefined> {
  if (this.behavior !== "invoke") return;
  return this.run(command, { ...config, with: rubyCommand() });
}

export async function thor(
  this: ActionsHost,
  command: unknown,
  ...args: unknown[]
): Promise<string | boolean | null | undefined> {
  const config = (rbObjIsKindOf(args.at(-1) ?? null, Hash) ? args.pop() : {}) as Record<
    string,
    unknown
  >;
  const verbose = "verbose" in config ? hashDelete(config, "verbose") : true;
  const pretend = "pretend" in config ? hashDelete(config, "pretend") : false;
  const capture = "capture" in config ? hashDelete(config, "capture") : false;

  args.unshift(command);
  args.push(Options.toSwitches(config));
  command = strip(args.flat(Infinity).join(" "));

  return this.run(command, { with: ":thor", verbose, pretend, capture });
}

/** @internal */
function _sharedConfiguration(this: ActionsHost): Record<string, unknown> {
  return Object.assign(rbCallSuper(this, _sharedConfiguration) as Record<string, unknown>, {
    destinationRoot: this.destinationRoot,
  });
}

/** @internal */
function _cleanupOptionsAndSet(
  this: ActionsHost,
  options: unknown[] | Record<string, unknown>,
  key: string,
): void {
  if (Array.isArray(options)) {
    for (const i of ["--force", "-f", "--skip", "-s"]) aryDelete(options, i);
    options.push(`--${key}`);
  } else if (rbObjIsKindOf(options, Hash)) {
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options is a Hash here, which hashDelete dispatches on
    for (const i of ["force", "skip"]) hashDelete(options, i);
    // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options is a Hash here, which mergeBang dispatches on
    mergeBang(options, { [key]: true });
  }
}

export const Actions = {
  [included](base: object): void {
    extend(base, ClassMethods);
  },
  action,
  relativeToOriginalDestinationRoot,
  sourcePaths,
  findInSourcePaths,
  inside,
  inRoot,
  apply,
  run,
  runRubyScript,
  thor,
  directory,
  emptyDirectory,
  createFile,
  addFile,
  createLink,
  addLink,
  copyFile,
  linkFile,
  get,
  template,
  chmod,
  prependToFile,
  prependFile,
  appendToFile,
  appendFile,
  injectIntoClass,
  injectIntoModule,
  gsubFileBang,
  gsubFile,
  uncommentLines,
  commentLines,
  removeFile,
  removeDir,
  /** @internal */
  concat,
  /** @internal */
  capture,
  /** @internal */
  withOutputBuffer,
  insertIntoFileBang,
  injectIntoFileBang,
  insertIntoFile,
  injectIntoFile,
  _sharedConfiguration,
  _cleanupOptionsAndSet,
};
rbModAttrReader({ prototype: Actions }, "behavior");
rbModAttrWriter({ prototype: Actions }, "behavior");
Object.defineProperty(Actions, "destinationRoot", {
  get: destinationRoot,
  set: setDestinationRoot,
  enumerable: true,
  configurable: true,
});
Object.defineProperty(Actions, "outputBuffer", {
  get: outputBuffer,
  set: setOutputBuffer,
  enumerable: true,
  configurable: true,
});
