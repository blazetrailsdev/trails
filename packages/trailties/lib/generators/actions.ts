import type { Basic } from "@blazetrails/thor/shell/basic";
import { File } from "@blazetrails/ruby-compat/file";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbFRequire } from "@blazetrails/ruby-compat/load";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { chomp, extractOptionsBang, indent, stripHeredoc } from "@blazetrails/activesupport";
import { silenceWarnings } from "@blazetrails/activesupport/core-ext/kernel/reporting";
import { Trails } from "../trails.js";
import { run, type ActionsHost as ThorActionsHost } from "@blazetrails/thor/actions";
import { createFile } from "@blazetrails/thor/actions/create-file";
import type { gsubFile } from "@blazetrails/thor/actions/file-manipulation";

export interface ActionsHost {
  options: { quiet?: boolean };
  behavior: "invoke" | "revoke";
  say(message: unknown, color?: string | null): void;
  sayStatus(status: unknown, message: unknown, logStatus?: string | boolean): void;
  inRoot<T>(block: () => T | Promise<T>): Promise<T>;
  injectIntoFile(destination: string, ...args: unknown[]): unknown;
  gsubFile: OmitThisParameter<typeof gsubFile>;
  findInSourcePaths(file: string): Promise<string>;
  /** @internal */
  _indentation: number;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  _gemGroups: string[];
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE naming-shape-pairs-ruby-class-variables
   */
  _githubRepos: { repo: string; options: Record<string, unknown> }[];
  prependFile(path: string, ...args: unknown[]): unknown;
  trailsCommand: OmitThisParameter<typeof trailsCommand>;
}

export interface GemOptions {
  version?: string | string[];
  comment?: string;
  group?: string | string[];
  [key: string]: unknown;
}

/**
 * @missingRailsCall quote — PERMANENT
 * @inventedArm writeAsync — PERMANENT
 * @inventedArm every — PERMANENT
 * @inventedArm github — PERMANENT
 * @inventedArm ref — PERMANENT
 */
export async function gem(this: ActionsHost, ...args: (string | GemOptions)[]): Promise<void> {
  const options = (extractOptionsBang(args) ?? {}) as GemOptions;
  const [name, ...versions] = args as string[];

  let message = name;

  delete options.comment;

  let _versions: string[] = [];
  const given = versions.length > 0 ? versions : options.version;
  delete options.version;
  if (given != null) {
    _versions = [given].flat();
    message += ` (${_versions.join(", ")})`;
  }
  if (options.git) message = String(options.git);

  log.call(this, "gemfile", message);

  const groups = [...this._gemGroups, ...[options.group ?? []].flat()];
  const source =
    options.github != null ? { repo: String(options.github), options } : this._githubRepos.at(-1);
  const gitOptions = options.github != null ? options : (source?.options ?? {});
  const ref = gitOptions.ref ?? gitOptions.branch ?? gitOptions.tag;

  await this.inRoot(async () => {
    const json = JSON.parse(await File.readAsync("package.json")) as Record<
      string,
      Record<string, string> | undefined
    >;
    const key =
      groups.length > 0 && groups.every((g) => g === "development" || g === "test")
        ? "devDependencies"
        : "dependencies";
    json[key] = {
      ...json[key],
      [name]: options.git
        ? String(options.git)
        : source != null
          ? `github:${source.repo}${ref != null ? `#${String(ref)}` : ""}`
          : _versions.join(" ") || "*",
    };
    await File.writeAsync("package.json", `${JSON.stringify(json, null, 2)}\n`);
  });
}

export async function gemGroup(
  this: ActionsHost,
  ...names: (string | Record<string, unknown> | ((this: ActionsHost) => unknown))[]
): Promise<void> {
  const block = names.pop() as (this: ActionsHost) => unknown;
  const options = (extractOptionsBang(names) ?? {}) as Record<string, unknown>;
  const str = (names as string[]).map((n) => `:${n}`);
  if (Object.keys(options).length > 0) str.push(quote(options));
  log.call(this, "gemfile", `group ${str.join(", ")}`);

  await this.inRoot(async () => {
    this._gemGroups.push(...(names as string[]));
    try {
      await withIndentation.call(
        this,
        block as (this: Pick<ActionsHost, "_indentation">) => unknown,
      );
    } finally {
      this._gemGroups.length -= names.length;
    }
  });
}

/** @missingRailsCall appendFileWithNewline — PERMANENT */
export async function github(
  this: ActionsHost,
  repo: string,
  options: Record<string, unknown> = {},
  block?: (this: ActionsHost) => unknown,
): Promise<void> {
  const str = [quote(repo)];
  if (Object.keys(options).length > 0) str.push(quote(options));
  log.call(this, "github", `github ${str.join(", ")}`);

  await this.inRoot(async () => {
    this._githubRepos.push({ repo, options });
    try {
      await withIndentation.call(
        this,
        block as (this: Pick<ActionsHost, "_indentation">) => unknown,
      );
    } finally {
      this._githubRepos.pop();
    }
  });
}

/**
 * @missingRailsCall quote — PERMANENT
 * @inventedArm prependFile — PERMANENT
 */
export async function addSource(
  this: ActionsHost,
  source: string,
  options: Record<string, unknown> = {},
  block?: (this: ActionsHost) => unknown,
): Promise<void> {
  log.call(this, "source", source);

  await this.inRoot(async () => {
    if (block) {
      await withIndentation.call(
        this,
        block as (this: Pick<ActionsHost, "_indentation">) => unknown,
      );
    } else {
      await this.prependFile(".npmrc", `registry=${source}\n`, { verbose: false });
    }
  });
}

export interface EnvironmentOptions {
  env?: string | string[] | null;
}

export async function environment(
  this: ActionsHost,
  data: string | null = null,
  options: EnvironmentOptions = {},
  block?: () => string,
): Promise<void> {
  const sentinel = " extends Trails.Application {\n  static {\n";
  const envFileSentinel = "Trails.application.configure(function () {\n";
  if (block) data ??= block();

  await this.inRoot(async () => {
    if (options.env == null) {
      await this.injectIntoFile("config/application.ts", optimizeIndentation(data, 4), {
        after: sentinel,
        verbose: false,
      });
    } else {
      for (const env of ([] as string[]).concat(options.env)) {
        await this.injectIntoFile(`config/environments/${env}.ts`, optimizeIndentation(data, 2), {
          after: envFileSentinel,
          verbose: false,
        });
      }
    }
  });
}

export const application = environment;

export async function git(
  this: ActionsHost,
  commands: string | Record<string, string> = {},
): Promise<void> {
  if (typeof commands === "string") {
    await run.call(this as unknown as ThorActionsHost, `git ${commands}`);
  } else {
    for (const [cmd, options] of Object.entries(commands)) {
      await run.call(this as unknown as ThorActionsHost, `git ${cmd} ${options}`);
    }
  }
}

export async function vendor(
  this: ActionsHost,
  filename: string,
  data: string | null = null,
  block?: () => string,
): Promise<unknown> {
  log.call(this, "vendor", filename);
  if (block) data ??= block();
  return createFile.call(
    this as unknown as ThorActionsHost,
    `vendor/${filename}`,
    optimizeIndentation(data),
    { verbose: false },
  );
}

export async function lib(
  this: ActionsHost,
  filename: string,
  data: string | null = null,
  block?: () => string,
): Promise<unknown> {
  log.call(this, "lib", filename);
  if (block) data ??= block();
  return createFile.call(
    this as unknown as ThorActionsHost,
    `lib/${filename}`,
    optimizeIndentation(data),
    { verbose: false },
  );
}

export async function rakefile(
  this: ActionsHost,
  filename: string,
  data: string | null = null,
  block?: () => string,
): Promise<unknown> {
  log.call(this, "rakefile", filename);
  if (block) data ??= block();
  return createFile.call(
    this as unknown as ThorActionsHost,
    `lib/tasks/${filename}`,
    optimizeIndentation(data),
    { verbose: false },
  );
}

export async function initializer(
  this: ActionsHost,
  filename: string,
  data: string | null = null,
  block?: () => string,
): Promise<unknown> {
  log.call(this, "initializer", filename);
  if (block) data ??= block();
  return createFile.call(
    this as unknown as ThorActionsHost,
    `config/initializers/${filename}`,
    optimizeIndentation(data),
    {
      verbose: false,
    },
  );
}

export function generate(
  this: ActionsHost,
  what: string,
  ...args: Array<string | TrailsCommandOptions>
): Promise<unknown> {
  log.call(this, "generate", what);

  const options = extractOptionsBang(args) as TrailsCommandOptions;
  options.abortOnFailure = !options.inline;

  return this.trailsCommand(`generate ${what} ${args.join(" ")}`, options);
}

export interface RakeOptions {
  env?: string;
  sudo?: boolean;
  capture?: boolean;
  abortOnFailure?: boolean;
}

export function rake(
  this: ActionsHost,
  command: string,
  options: RakeOptions = {},
): Promise<string | boolean | null | undefined> {
  return executeCommand.call(this, "rake", command, options);
}

const commandModule = "../command.js";
const loadPath: Record<string, () => Promise<unknown>> = {
  "trails/command": () => import(commandModule),
};

export interface TrailsCommandOptions extends RakeOptions {
  inline?: boolean;
  shell?: Basic;
}

/** @inventedArm rbFRequire — PERMANENT */
export async function trailsCommand(
  this: ActionsHost,
  command: string,
  options: TrailsCommandOptions = {},
): Promise<unknown> {
  if (options.inline) {
    log.call(this, "trails", command);
    let args: string[];
    [command, ...args] = Shellwords.shellwords(command);
    await rbFRequire(loadPath, "trails/command");
    return await this.inRoot(() =>
      silenceWarnings(() => Trails.Command!.invoke(command, args, { ...options })),
    );
  } else {
    return await executeCommand.call(this, "trails", command, options);
  }
}

export interface RouteOptions {
  namespace?: string | string[] | null;
}

export async function route(
  this: ActionsHost,
  routingCode: string,
  { namespace = null }: RouteOptions = {},
): Promise<void> {
  const namespaces = namespace == null ? [] : ([] as string[]).concat(namespace);
  let namespacePattern = routeNamespacePattern(namespaces);
  routingCode = [...namespaces]
    .reverse()
    .reduce(
      (code, name) =>
        `this.namespace(${JSON.stringify(name)}, () => {\n${rebaseIndentation(code, 2)}});`,
      routingCode,
    );

  log.call(this, "route", routingCode);

  await this.inRoot(async () => {
    const namespaceMatch = await matchFile("config/routes.ts", namespacePattern);
    if (namespaceMatch) {
      const captures = namespaceMatch
        .slice(1)
        .filter((c): c is string => c != null)
        .map((c) => c.length);
      const baseIndent = captures[0];
      const existingBlockIndent = captures.length > 1 ? captures.at(-1) : undefined;
      const existingLinePattern = new RegExp(
        `^[ ]{${existingBlockIndent == null ? "," : `0,${existingBlockIndent}`}}\\S.+\\n?`,
        "gm",
      );
      routingCode = rebaseIndentation(routingCode, baseIndent + 2).replace(existingLinePattern, "");
      namespacePattern = new RegExp(regexpEscape(namespaceMatch[0]));
    }

    await this.injectIntoFile("config/routes.ts", routingCode, {
      after: namespacePattern,
      verbose: false,
      force: false,
    });

    if (this.behavior === "revoke" && namespaces.length > 0 && namespaceMatch) {
      const emptyBlockPattern = new RegExp(
        `(${namespacePattern.source})((?:\\s*\\}\\);\\n){1,${namespaces.length}})`,
      );
      await this.gsubFile(
        "config/routes.ts",
        emptyBlockPattern,
        { verbose: false, force: true },
        (matched: string) => {
          let [beginning, ending] = emptyBlockPattern.exec(matched)!.slice(1);
          let stripped: string;
          while (
            ending !== "" &&
            (stripped = beginning.replace(/^[ ]*this\.namespace\(.+ \{\n\s*(?![^])/m, "")) !==
              beginning
          ) {
            beginning = stripped;
            ending = ending.replace(/^\s*\}\);\n/, "");
          }
          return beginning + ending;
        },
      );
    }
  });
}

export async function readme(this: ActionsHost, path: string): Promise<void> {
  log.call(this, await File.readAsync(await this.findInSourcePaths(path)));
}

export function log(this: ActionsHost, ...args: unknown[]): void {
  if (args.length === 1) {
    if (!this.options.quiet) this.say(String(args[0]));
  } else {
    args.push(this.behavior === "invoke" ? "green" : "red");
    this.sayStatus(...(args as [unknown, unknown, string]));
  }
}

export function executeCommand(
  this: ActionsHost,
  executor: string,
  command: string,
  options: RakeOptions = {},
): Promise<string | boolean | null | undefined> {
  log.call(this, executor, command);
  const sudo = options.sudo && !Gem.isWinPlatform() ? "sudo " : "";
  const config = {
    env: { TRAILS_ENV: options.env || ENV.TRAILS_ENV || "development" },
    verbose: false,
    capture: options.capture,
    abortOnFailure: options.abortOnFailure,
  };
  return this.inRoot(() =>
    run.call(
      this as unknown as ThorActionsHost,
      `${sudo}${Shellwords.escape(Gem.ruby())} bin/${executor} ${command}`,
      config,
    ),
  );
}

/** @missingRailsArgs indent — PERMANENT */
export function optimizeIndentation(value: unknown, amount: number = 0): string {
  if (typeof value !== "string") return `${String(value ?? "")}\n`;
  return `${chomp(indent(stripHeredoc(value), amount))}\n`;
}

export const rebaseIndentation = optimizeIndentation;

export function quote(value: unknown): string {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value)
      .map(([k, v]) => `${k}: ${quote(v)}`)
      .join(", ");
  }
  if (typeof value !== "string") return rbInspect(value);

  return `"${value.replaceAll("'", '"')}"`;
}

export function indentation(this: Pick<ActionsHost, "_indentation">): string {
  return "  ".repeat(this._indentation);
}

export async function withIndentation<H extends Pick<ActionsHost, "_indentation">, T>(
  this: H,
  block: (this: H, host: H) => T,
): Promise<Awaited<T>> {
  this._indentation += 1;
  try {
    return await block.call(this, this);
  } finally {
    this._indentation -= 1;
  }
}

/** @internal */
async function matchFile(path: string, pattern: RegExp): Promise<RegExpMatchArray | null> {
  if (await File.isExistAsync(path)) return (await File.readAsync(path)).match(pattern);
  return null;
}

/** @internal */
function routeNamespacePattern(namespace: string[]): RegExp {
  const pattern = namespace
    .map((name, i) => [name, i] as const)
    .reverse()
    .reduce<string | null>((pattern, [name, i]) => {
      const cumulativeMargin = `\\${i + 1}[ ]{2}`;
      const blankOrIndentedLine = `^[ ]*\\n|^${cumulativeMargin}.*\\n`;
      return `(?:(?:${blankOrIndentedLine})*?^(${cumulativeMargin})this\\.namespace\\(${regexpEscape(JSON.stringify(name))}, \\(\\) => \\{\\n${pattern ?? ""})?`;
    }, null);
  return new RegExp(
    `^([ ]*).+\\.routes\\(\\)\\.draw\\(function \\(\\) \\{[ ]*\\n${pattern ?? ""}`,
    "m",
  );
}
