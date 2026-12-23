import "../constants.test-unit-runner.generated.js";
import { Formatter, SpellChecker } from "@blazetrails/did-you-mean";
import { FileList } from "@blazetrails/rake";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import type { Method } from "@blazetrails/ruby-compat/method";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Range } from "@blazetrails/ruby-compat/range";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { setVerbose } from "@blazetrails/ruby-compat/verbose";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { TestParser } from "./test-parser.js";
import { TestUnitReporter } from "./reporter.js";

interface Runnable {
  isMethodDefined(method: string): boolean;
  instanceMethod(method: string): Pick<Method, "sourceLocation">;
}

type Pattern = [string, string[]];

export class InvalidTestError extends ArgumentError {
  constructor(path: string, suggestion: string) {
    super(`Could not load test file: ${path}.\n${suggestion}`.trimEnd());
  }

  backtrace(..._args: unknown[]): string[] {
    return [];
  }
}

export class Runner {
  static readonly TEST_FOLDERS = [
    "models",
    "helpers",
    "channels",
    "controllers",
    "mailers",
    "integration",
    "jobs",
    "mailboxes",
  ];
  static readonly PATH_ARGUMENT_PATTERN = /^(?!\/.+\/$)[.\w]*[/\\]/m;
  static readonly filters: Pattern[] = [];
  static #loadTestFiles = false;

  static get loadTestFiles(): boolean {
    return Runner.#loadTestFiles;
  }

  get loadTestFiles(): boolean {
    return Runner.loadTestFiles;
  }

  static attachBeforeLoadOptions(opts: { on(...args: unknown[]): unknown }): void {
    opts.on("--warnings", "-w", "Run with Ruby warnings enabled", () => {});
    opts.on("-e", "--environment ENV", "Run tests in the ENV environment", () => {});
  }

  static parseOptions(argv: string[]): void {
    const index = (arg: string): number | null => {
      const found = argv.indexOf(arg);
      return found === -1 ? null : found;
    };

    const envIndex = index("--environment") ?? index("-e");
    let environment: string | undefined;
    if (envIndex != null) {
      argv.splice(envIndex, 1);
      environment = argv.splice(envIndex, 1)[0].trim();
    }
    setEnv("TRAILS_ENV", environment ?? "test");

    const wIndex = index("--warnings") ?? index("-w");
    if (wIndex != null) setVerbose(argv.splice(wIndex, 1)[0]);
  }

  static async runFromRake(testCommand: string, argv: string[] = []): Promise<boolean> {
    const success = await rbFSystem(
      "trails",
      testCommand,
      ...argv,
      ...Shellwords.shellwords(env.TESTOPTS ?? ""),
    );
    return success || exit(false);
  }

  /**
   * @inventedArm rbFSystem — PERMANENT
   * @inventedArm if — PERMANENT
   */
  static async run(args: string[] = []): Promise<void> {
    Runner.#loadTestFiles = true;
    this.rejectUnknownOptions(args);
    const testFiles = args.filter(
      (arg, index) => !arg.startsWith("-") && !["-n", "--name", "--seed"].includes(args[index - 1]),
    );
    const tests = await this.loadTests(testFiles);
    const name = await this.nameFilter(args, tests);
    const locations = await this.testLocations(tests, name);

    const lineFiltered = this.filters.some(([, lines]) => lines.length > 0);
    const verbose = args.includes("-v") || args.includes("--verbose");
    const failFast = args.includes("-f") || args.includes("--fail-fast");
    const appRoot = new TestUnitReporter()["appRoot"]();
    const reporter = `./vitest-reporter${/\.[jt]s$/.exec(import.meta.url)![0]}`;
    const success = await rbFSystem(
      {
        PATH: [File.expandPath("node_modules/.bin"), env.PATH ?? ""].join(File.PATH_SEPARATOR),
        TRAILS_TEST_EXECUTABLE: TestUnitReporter.executable,
        ...(appRoot != null ? { TRAILS_TEST_PWD: appRoot } : {}),
        ...(verbose ? { TRAILS_TEST_VERBOSE: "1" } : {}),
        ...(failFast ? { TRAILS_TEST_FAIL_FAST: "1" } : {}),
        ...(lineFiltered || name != null ? { TRAILS_TEST_FILTERED: "1" } : {}),
        ...(TopLevel.ENGINE_ROOT != null ? { ENGINE_ROOT: TopLevel.ENGINE_ROOT } : {}),
      },
      "vitest",
      "run",
      ...(locations.length > 0 ? locations : ["--passWithNoTests", "../../.none"]),
      ...(name != null && !lineFiltered ? ["-t", name.source] : []),
      ...(failFast ? ["--bail", "1"] : []),
      ...(args.includes("--seed") ? ["--sequence.seed", args[args.indexOf("--seed") + 1]] : []),
      "--reporter",
      decodeURIComponent(new URL(reporter, import.meta.url).pathname),
    );
    if (success == null) throw new LoadError("cannot load such file -- vitest");
    if (!success) exit(false);
  }

  static async loadTests(argv: string[]): Promise<string[]> {
    const patterns = await this.extractFilters(argv);
    const tests = await this.listTests(patterns);
    const paths = (await tests.toA()) as string[];
    for (const path of paths) {
      const absPath = File.expandPath(path);
      try {
        if (!(await File.isExistAsync(absPath))) {
          const error = new LoadError(`cannot load such file -- ${absPath}`);
          error.path = absPath;
          throw error;
        }
      } catch (exception) {
        if (exception instanceof LoadError && exception.path === absPath) {
          const allTests = (await (
            await this.listTests([this.defaultTestGlob()])
          ).toA()) as string[];
          const corrections = new SpellChecker({ dictionary: allTests }).correct(path);

          if (corrections.length === 0) {
            throw exception;
          }
          throw new InvalidTestError(path, Formatter.messageFor(corrections));
        } else {
          throw exception;
        }
      }
    }
    return paths;
  }

  static composeFilter(runnable: Runnable, filter: unknown): unknown {
    filter = this.normalizeDeclarativeTestFilter(filter);

    if (this.filters.some(([, lines]) => lines.length > 0)) {
      return new CompositeFilter(runnable, filter, this.filters);
    } else {
      return filter;
    }
  }

  /** @internal */
  private static async extractFilters(argv: string[]): Promise<string[]> {
    const patterns: string[] = [];
    for (let path of argv) {
      path = path.replaceAll("\\", "/");
      if (/(:\d+(-\d+)?)+$/.test(path)) {
        const [file, ...lines] = path.split(":");
        this.filters.push([file, lines]);
        patterns.push(file);
      } else if (await File.isDirectoryAsync(path)) {
        patterns.push(`${path}/**/*.test.ts`);
      } else {
        this.filters.push([path, []]);
        patterns.push(path);
      }
    }
    return patterns;
  }

  /** @internal */
  private static defaultTestGlob(): string {
    return env.DEFAULT_TEST ?? "test/**/*.test.ts";
  }

  /** @internal */
  private static defaultTestExcludeGlob(): string {
    return env.DEFAULT_TEST_EXCLUDE ?? "test/{system,dummy,fixtures}/**/*.test.ts";
  }

  /** @internal */
  private static isRegexpFilter(arg: string): boolean {
    return arg.startsWith("/") && arg.endsWith("/");
  }

  /** @internal */
  private static isPathArgument(arg: string): boolean {
    return this.PATH_ARGUMENT_PATTERN.test(arg);
  }

  /** @internal */
  private static async listTests(patterns: string[]): Promise<FileList> {
    const tests = FileList.get(patterns.length > 0 ? patterns : this.defaultTestGlob());
    if (patterns.length === 0) await tests.exclude(this.defaultTestExcludeGlob());
    await tests.exclude(/test\/isolation\/assets\/node_modules/);
    return tests;
  }

  /** @internal */
  private static normalizeDeclarativeTestFilter(filter: unknown): unknown {
    if (typeof filter === "string") {
      if (this.isRegexpFilter(filter)) {
        filter = `${filter.replace(/\s+/g, "_").replace(/\/$/, "")}|${filter.replace(/^\//, "")}`;
      } else if (!filter.startsWith("test_")) {
        filter = `test_${filter.replace(/\s+/g, "_")}`;
      }
    }
    return filter;
  }

  /** @internal */
  private static async testLocations(tests: string[], name: RegExp | null): Promise<string[]> {
    await TestParser.requireParser();
    const locations: string[] = [];
    for (const path of tests) {
      const patterns = this.filters.filter(([file]) => file === path);
      const lineFiltered = this.filters.some(([, lines]) => lines.length > 0);
      if (!lineFiltered || patterns.some(([, lines]) => lines.length === 0)) {
        locations.push(path);
        continue;
      }

      const wanted = patterns.flatMap(([, lines]) =>
        lines.map((line) => {
          const [first, last] = line.split("-").map(Number);
          return new Range(first, last ?? first);
        }),
      );
      const seen = new Set<number>();
      for (const [begin, end, title] of TestParser.calls(path)) {
        const test = new Range(begin, end);
        if (
          wanted.some((range) => range.overlaps(test)) ||
          (name != null && (title === "" || name.test(title)))
        ) {
          if (seen.has(begin)) continue;
          seen.add(begin);
          locations.push(`${path}:${begin}`);
        }
      }
    }
    return locations;
  }

  /** @internal */
  private static rejectUnknownOptions(argv: string[]): void {
    argv.forEach((arg, index) => {
      const value = ["-n", "--name", "--seed"].includes(argv[index - 1]);
      if (
        arg.startsWith("-") &&
        !value &&
        !/^(-n|--name\b|--seed\b|-f$|--fail-fast$|-v$|--verbose$)/.test(arg)
      ) {
        STDOUT.puts();
        STDOUT.puts(`invalid option: ${arg}`);
        STDOUT.puts();
        STDOUT.puts("Usage: trails test [PATHS...] [options]");
        STDOUT.puts("    -n, --name PATTERN   Filter run on /regexp/ or string.");
        STDOUT.puts("    -f, --fail-fast      Abort test run on first failure or error.");
        STDOUT.puts("    -v, --verbose        Verbose.");
        STDOUT.puts("    -w, --warnings       Run with Ruby warnings enabled.");
        STDOUT.puts("    -e, --environment    Run tests in the ENV environment.");
        exit(1);
      }
    });
  }

  /** @internal */
  private static async nameFilter(argv: string[], tests: string[]): Promise<RegExp | null> {
    const index = argv.findIndex((arg) => /^(-n|--name)$/.test(arg));
    const inline = argv.map((arg) => /^(?:-n|--name=)(.+)$/.exec(arg)).find((match) => match);
    const name = index === -1 ? inline?.[1] : argv[index + 1];
    if (name == null) return null;
    const regexp = this.isRegexpFilter(name) ? new RegExp(name.slice(1, -1)) : null;
    await TestParser.requireParser();
    const names = new Set(regexp == null ? [name] : []);
    for (const path of tests) {
      for (const [, , fullName, title] of TestParser.calls(path)) {
        const spaced = fullName.replaceAll(" > ", " ");
        const named =
          regexp == null
            ? title === name || spaced === name
            : regexp.test(spaced) && !regexp.test(fullName);
        if (named && fullName !== "") names.add(fullName);
      }
    }
    if (regexp != null && names.size === 0) return regexp;
    const whole = `^(?:${[...names].map(regexpEscape).join("|")})$`;
    return new RegExp(regexp == null ? whole : `${regexp.source}|${whole}`);
  }
}

export class CompositeFilter {
  readonly namedFilter: string | RegExp | null | undefined;
  /** @internal */
  private _runnable: Runnable;
  /** @internal */
  private _filters: (string | RegExp | Filter)[];

  constructor(runnable: Runnable, filter: unknown, patterns: Pattern[]) {
    this._runnable = runnable;
    this.namedFilter = this.deriveNamedFilter(filter);
    this._filters = [this.namedFilter, ...this.deriveLineFilters(patterns)].filter(
      (filter) => filter != null,
    );
  }

  caseEquals(method: string): boolean {
    return this._filters.some((filter) => {
      if (filter instanceof RegExp) return filter.test(method);
      if (typeof filter === "string") return filter === method;
      return filter.caseEquals(method);
    });
  }

  /** @internal */
  private deriveNamedFilter(filter: unknown): string | RegExp | null | undefined {
    if (rbObjRespondTo(filter, "namedFilter")) {
      return (filter as CompositeFilter).namedFilter;
    }
    const match = typeof filter === "string" ? /\/(.*)\//.exec(filter) : null;
    if (match) {
      return new RegExp(match[1]);
    } else if (typeof filter === "string") {
      return filter;
    }
    return undefined;
  }

  /** @internal */
  private deriveLineFilters(patterns: Pattern[]): Filter[] {
    return patterns.flatMap(([file, lines]) => {
      if (lines.length === 0) {
        return file ? [new Filter(this._runnable, file, null)] : [];
      } else {
        return lines.map((line) => new Filter(this._runnable, file, line));
      }
    });
  }
}

export class Filter {
  /** @internal */
  private _runnable: Runnable;
  /** @internal */
  private _file: string;
  /** @internal */
  private _lineRange?: Range<number>;

  constructor(runnable: Runnable, file: string, lineOrRange: string | null) {
    this._runnable = runnable;
    this._file = File.expandPath(file);
    if (lineOrRange != null) {
      const [first, last] = lineOrRange.split("-").map(Number);
      this._lineRange = new Range(first, last ?? first);
    }
  }

  caseEquals(method: string): boolean {
    if (!this._runnable.isMethodDefined(method)) return false;

    if (this._lineRange) {
      const definition = this.definitionFor(this._runnable.instanceMethod(method));
      return definition?.[0] === this._file && this._lineRange.overlaps(definition[1]);
    } else {
      return this._runnable.instanceMethod(method).sourceLocation()![0] === this._file;
    }
  }

  /** @internal */
  private definitionFor(method: Pick<Method, "sourceLocation">): [string, Range<number>] | null {
    return TestParser.definitionFor(method);
  }
}
