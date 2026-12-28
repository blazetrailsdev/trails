import "../constants.app-base.generated.js";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno, SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { rbFBackquote } from "@blazetrails/ruby-compat/kernel-system";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { dasherize, isPresent, presence, underscore } from "@blazetrails/activesupport";
import { Error as ThorError } from "@blazetrails/thor/error";
import { Trails } from "../trails.js";
import { Generators } from "../generators.js";
import { Base, type GeneratorOptions, type GeneratorConfig } from "./base.js";
import * as Actions from "./actions.js";
import type { ActionsHost, TrailsCommandOptions } from "./actions.js";
import { DATABASES, Database, type DatabaseName } from "./database.js";
import { Error } from "./base.js";
import { AppName } from "./app-name.js";
import { BundleHelper } from "./bundle-helper.js";
import { TSort } from "@blazetrails/ruby-compat/tsort";

export type AppBaseOptions = GeneratorOptions & {
  devServer?: "in-process";
  appPath: string;
  name?: string;
  database?: DatabaseName;
  template?: string;
  api?: boolean;
  update?: boolean;
  devcontainer?: boolean;
  dev?: boolean;
  edge?: boolean;
  main?: boolean;
  javascript?: string;
  css?: string;
  [k: `skip${string}`]: boolean | undefined;
};

export const NODE_LTS_VERSION = "20.11.1";
export const BUN_VERSION = "1.0.1";

export const JAVASCRIPT_OPTIONS = ["vite", "bun", "webpack", "esbuild", "rollup"];
export const CSS_OPTIONS = ["tailwind", "bootstrap", "bulma", "postcss", "sass"];

export interface AppBase extends Included<typeof AppName>, Included<typeof BundleHelper> {
  shebang(): string;
}

export abstract class AppBase extends Base {
  declare appPath: string;
  declare options: AppBaseOptions;
  declare trailsTemplate?: string;
  private _database?: Database;
  declare readonly packageManager?: string;
  declare readonly sqliteDriver?: string;
  /** @internal */
  private _impliedOptions?: Record<string, string[]>;
  /** @internal */
  private _impliedOptionsConflicts: string[] = [];
  /** @internal */
  private _builder?: object;
  /** @internal */
  protected _argv: unknown[];
  /** @internal */
  protected _gemFilter: (gem: unknown) => boolean;
  /** @internal */
  private _userDefaultBranch?: string;

  static {
    include(this, AppName);
    include(this, BundleHelper);
    this.addShebangOptionBang();
    this.argument("appPath", { type: "string" });
    this.noCommands(() => this.methodAdded("requiredRailties"));
    this.noCommands(() => this.methodAdded("includeAllRailties"));
    this.noCommands(() => this.methodAdded("trailsRequireStatement"));
    this.noCommands(() => this.methodAdded("sqlite3"));
    this.noCommands(() => this.methodAdded("skipStorage"));
    this.noCommands(() => this.methodAdded("keeps"));
    this.noCommands(() => this.methodAdded("isDevcontainer"));
    this.noCommands(() => this.methodAdded("skipDevcontainer"));
    this.noCommands(() => this.methodAdded("dependsOnSystemTest"));
    this.noCommands(() => this.methodAdded("packageEntries"));
    this.noCommands(() => this.methodAdded("trailsPackageEntry"));
    this.noCommands(() => this.methodAdded("trailsDevPackages"));
    this.noCommands(() => this.methodAdded("applyTrailsTemplate"));
    this.noCommands(() => this.methodAdded("setDefaultAccessorsBang"));
    this.noCommands(() => this.methodAdded("reportImpliedOptions"));
    this.noCommands(() => this.methodAdded("createRoot"));
    this.noCommands(() => this.methodAdded("targetTrailsPrerelease"));
  }

  static strictArgsPosition(): boolean {
    return false;
  }

  static addSharedOptionsFor(name: string): void {
    this.classOption("name", { type: "string", aliases: "-n", desc: "Name of the app" });
    this.classOption("template", {
      type: "string",
      aliases: "-m",
      desc: `Path to some ${name} template (can be a filesystem path or URL)`,
    });
    this.classOption("database", {
      type: "string",
      aliases: "-d",
      default: "sqlite3",
      enum: [...DATABASES],
      desc: "Preconfigure for selected database",
    });
    this.classOption("skipGit", {
      type: "boolean",
      aliases: "-G",
      default: null,
      desc: "Skip git init, .gitignore and .gitattributes",
    });
    this.classOption("skipDocker", {
      type: "boolean",
      default: null,
      desc: "Skip Dockerfile, .dockerignore and bin/docker-entrypoint",
    });
    this.classOption("skipKeeps", {
      type: "boolean",
      default: null,
      desc: "Skip source control .keep files",
    });
    this.classOption("skipActionMailer", {
      type: "boolean",
      aliases: "-M",
      default: null,
      desc: "Skip Action Mailer files",
    });
    this.classOption("skipActionMailbox", {
      type: "boolean",
      default: null,
      desc: "Skip Action Mailbox gem",
    });
    this.classOption("skipActionText", {
      type: "boolean",
      default: null,
      desc: "Skip Action Text gem",
    });
    this.classOption("skipActiveRecord", {
      type: "boolean",
      aliases: "-O",
      default: null,
      desc: "Skip Active Record files",
    });
    this.classOption("skipActiveJob", { type: "boolean", default: null, desc: "Skip Active Job" });
    this.classOption("skipActiveStorage", {
      type: "boolean",
      default: null,
      desc: "Skip Active Storage files",
    });
    this.classOption("skipActionCable", {
      type: "boolean",
      aliases: "-C",
      default: null,
      desc: "Skip Action Cable files",
    });
    this.classOption("skipAssetPipeline", {
      type: "boolean",
      aliases: "-A",
      default: null,
      desc: "Skip the asset pipeline setup",
    });
    this.classOption("skipJavascript", {
      type: "boolean",
      aliases: ["-J", "--skip-js"],
      default: name === "plugin" ? true : null,
      desc: "Skip JavaScript files",
    });
    this.classOption("skipHotwire", {
      type: "boolean",
      default: null,
      desc: "Skip Hotwire integration",
    });
    this.classOption("skipJbuilder", { type: "boolean", default: null, desc: "Skip jbuilder gem" });
    this.classOption("skipTest", {
      type: "boolean",
      aliases: "-T",
      default: null,
      desc: "Skip test files",
    });
    this.classOption("skipSystemTest", {
      type: "boolean",
      default: null,
      desc: "Skip system test files",
    });
    this.classOption("skipBootsnap", { type: "boolean", default: null, desc: "Skip bootsnap gem" });
    this.classOption("skipDevGems", {
      type: "boolean",
      default: null,
      desc: "Skip development gems (e.g., web-console)",
    });
    this.classOption("skipThruster", {
      type: "boolean",
      default: null,
      desc: "Skip Thruster setup",
    });
    this.classOption("skipEslint", { type: "boolean", default: null, desc: "Skip ESLint setup" });
    this.classOption("skipBrakeman", {
      type: "boolean",
      default: null,
      desc: "Skip brakeman setup",
    });
    this.classOption("skipBundlerAudit", {
      type: "boolean",
      default: null,
      desc: "Skip bundler-audit setup",
    });
    this.classOption("skipCi", { type: "boolean", default: null, desc: "Skip GitHub CI files" });
    this.classOption("skipKamal", { type: "boolean", default: null, desc: "Skip Kamal setup" });
    this.classOption("skipSolid", {
      type: "boolean",
      default: null,
      desc: "Skip Solid Cache, Queue, and Cable setup",
    });
    this.classOption("dev", {
      type: "boolean",
      default: null,
      desc: `Set up the ${name} with package.json pointing to your Trails checkout`,
    });
    this.classOption("devcontainer", {
      type: "boolean",
      default: null,
      desc: "Generate devcontainer files",
    });
    this.classOption("edge", {
      type: "boolean",
      default: null,
      desc: `Set up the ${name} with a package.json pointing to the ${this.edgeBranch()} branch on the Trails repository`,
    });
    this.classOption("main", {
      type: "boolean",
      aliases: "--master",
      default: null,
      desc: `Set up the ${name} with package.json pointing to Trails repository main branch`,
    });
    this.classOption("rc", {
      type: "string",
      default: null,
      desc: "Path to file containing extra configuration options for trails command",
    });
    this.classOption("noRc", {
      type: "boolean",
      default: null,
      desc: "Skip loading of extra configuration options from .trailsrc file",
    });
    this.classOption("help", {
      type: "boolean",
      aliases: "-h",
      group: "trails",
      desc: "Show this help message and quit",
    });
  }

  static edgeBranch(): string {
    return Trails.gemVersion().isPrerelease()
      ? "main"
      : [...Trails.gemVersion().segments().slice(0, 2), "stable"].join("-");
  }

  constructor(
    positionalArgv: unknown[] = [],
    optionArgv: unknown = {},
    config: GeneratorConfig = {},
  ) {
    super(positionalArgv, optionArgv, config);
    this._argv = [...positionalArgv, ...(Array.isArray(optionArgv) ? optionArgv : [])];
    this._gemFilter = (_gem) => true;
    this.options = Object.fromEntries(
      this.options as unknown as Iterable<[string, unknown]>,
    ) as unknown as AppBaseOptions;
  }

  /** @internal */
  protected builder(): object {
    if (this._builder === undefined) {
      const builderClass = (
        this as unknown as { getBuilderClass(): new (generator: never) => object }
      ).getBuilderClass();
      include(builderClass, Trails.ActionMethods);
      const builder = new builderClass(this as never) as { generator?: unknown; options?: unknown };
      /** @inventedArm if — PERMANENT */
      if (!(builderClass.prototype instanceof Trails.ActionMethods)) {
        builder.generator = this;
        builder.options = this.options;
      }
      this._builder = builder;
    }
    return this._builder;
  }

  /** @internal */
  protected build(meth: string, ...args: unknown[]): unknown {
    if (rbObjRespondTo(this.builder(), meth)) return rbFSend(this.builder(), meth, ...args);
    return undefined;
  }

  /** @internal */
  protected deduceImpliedOptions(
    options: Record<string, unknown>,
    optionReasons: Record<string, string[]>,
    metaOptions: string[],
  ): Record<string, string[]> {
    const active: Record<string, string[]> = {};
    for (const [name, value] of Object.entries(options)) {
      if (value != null && value !== false) active[name] = [];
    }
    const irrevocable = new Set(Object.keys(active).filter((key) => !metaOptions.includes(key)));

    const deductionOrder = TSort.tsort<string>(
      (block: (key: string) => unknown) => Object.keys(optionReasons).forEach((key) => block(key)),
      (key: string, block: (reason: string) => unknown) =>
        optionReasons[key]?.forEach((reason) => block(reason)),
    );

    for (const name of deductionOrder) {
      const activeReasons = (optionReasons[name] ?? []).filter((reason) => reason in active);
      if (activeReasons.length > 0) active[name] ??= activeReasons;
      if (activeReasons.some((reason) => irrevocable.has(reason))) irrevocable.add(name);
    }

    const revoked = new Set(
      Object.keys(options).filter((name) => options[name] === false && !irrevocable.has(name)),
    );
    for (const name of [...deductionOrder].reverse()) {
      if (revoked.has(name)) (optionReasons[name] ?? []).forEach((reason) => revoked.add(reason));
    }
    metaOptions.forEach((option) => revoked.delete(option));

    const implied: Record<string, string[]> = {};
    for (const [name, reasons] of Object.entries(active)) {
      if (!(revoked.has(name) || reasons.every((reason) => revoked.has(reason)))) {
        implied[name] = reasons.filter((reason) => !revoked.has(reason));
      }
    }
    return implied;
  }

  static OPTION_IMPLICATIONS: Record<string, readonly string[]> = {
    skipActiveJob: ["skipActionMailer", "skipActiveStorage"],
    skipActiveRecord: ["skipActiveStorage", "skipSolid"],
    skipActiveStorage: ["skipActionMailbox", "skipActionText"],
    skipJavascript: ["skipHotwire"],
  };

  /** @internal */
  protected implyOptions(
    optionImplications: Record<string, readonly string[]> = AppBase.OPTION_IMPLICATIONS,
    { metaOptions = [] }: { metaOptions?: string[] } = {},
  ): void {
    const optionReasons: Record<string, string[]> = {};
    for (const [reason, implications] of Object.entries(optionImplications)) {
      for (const implication of implications) {
        (optionReasons[String(implication)] ??= []).push(reason);
      }
    }

    const options = this.options as unknown as Record<string, unknown>;
    this._impliedOptions = this.deduceImpliedOptions(
      options,
      optionReasons,
      metaOptions.map((option) => String(option)),
    );
    this._impliedOptionsConflicts = Object.keys(this._impliedOptions).filter(
      (name) => options[name] === false,
    );
    this.options = Object.freeze({
      ...options,
      ...Object.fromEntries(Object.keys(this._impliedOptions).map((name) => [name, true])),
    }) as unknown as AppBaseOptions;
  }

  /** @internal */
  reportImpliedOptions(): void {
    if (this._impliedOptions === undefined || Object.keys(this._impliedOptions).length === 0)
      return;

    this.say("Based on the specified options, the following options will also be activated:");
    this.say("");
    for (const [name, reasons] of Object.entries(this._impliedOptions)) {
      const dueTo = reasons.map((reason) => `--${dasherize(underscore(reason))}`).join(", ");
      this.say(`  --${dasherize(underscore(name))} [due to ${dueTo}]`);
      if (this._impliedOptionsConflicts.includes(name)) {
        this.say(`    ERROR: Conflicts with --no-${dasherize(underscore(name))}`, "red");
      }
    }
    this.say("");

    if (this._impliedOptionsConflicts.length > 0) {
      throw new RuntimeError("Cannot proceed due to conflicting options");
    }
  }

  protected async createRoot(): Promise<void> {
    this.isValidConst();

    await this.emptyDirectory(".");
    if (!this.options.pretend) FileUtils.cd(this.destinationRoot);
  }

  private _requiredRailties?: Record<string, boolean>;

  /** @internal */
  requiredRailties(): Record<string, boolean> {
    return (this._requiredRailties ??= {
      "@blazetrails/trailties/trailties/active-model": true,
      "@blazetrails/trailties/trailties/active-job": !this.options.skipActiveJob,
      "@blazetrails/trailties/trailties/active-record": !this.options.skipActiveRecord,
      "@blazetrails/activestorage/engine": !this.options.skipActiveStorage,
      "@blazetrails/trailties/trailties/action-controller": true,
      "@blazetrails/trailties/trailties/action-mailer": !this.options.skipActionMailer,
      "@blazetrails/actionmailbox/engine": !this.options.skipActionMailbox,
      "@blazetrails/actiontext/engine": !this.options.skipActionText,
      "@blazetrails/trailties/trailties/action-view": true,
      "@blazetrails/actioncable/engine": !this.options.skipActionCable,
      "@blazetrails/trailties/test-unit/trailtie": !this.options.skipTest,
    });
  }

  protected includeAllRailties(): boolean {
    return Object.values(this.requiredRailties()).every((required) => required);
  }

  /** @internal */
  trailsRequireStatement(): string {
    if (this.includeAllRailties()) {
      return `import "@blazetrails/trailties/all";`;
    } else {
      const requireStatements = Object.entries(this.requiredRailties()).map(
        ([railtie, required]) => `${!required ? "// " : ""}import "${railtie}";`,
      );

      return `import "@blazetrails/trailties/trails";
// Pick the frameworks you want:
${requireStatements.join("\n")}`;
    }
  }

  /** @internal */
  protected commentIf(value: string): string {
    const comment = rbObjRespondTo(this, value)
      ? rbFSend(this, value)
      : (this.options as unknown as Record<string, unknown>)[value];

    return comment != null && comment !== false ? "// " : "";
  }

  protected keeps(): boolean {
    return !this.options.skipKeeps;
  }
  protected sqlite3(): boolean {
    return !this.skipActiveRecord() && (this.options.database ?? "sqlite3") === "sqlite3";
  }
  /** @internal */
  protected skipActiveRecord(): boolean | undefined {
    return this.options.skipActiveRecord;
  }
  /** @internal */
  protected skipActiveStorage(): boolean | undefined {
    return this.options.skipActiveStorage;
  }
  protected skipStorage(): boolean {
    return !!this.skipActiveStorage() && !this.sqlite3();
  }
  /** @internal */
  protected skipActionCable(): boolean | undefined {
    return this.options.skipActionCable;
  }
  /** @internal */
  protected skipActionMailer(): boolean | undefined {
    return this.options.skipActionMailer;
  }
  /** @internal */
  protected skipActionMailbox(): boolean | undefined {
    return this.options.skipActionMailbox;
  }
  /** @internal */
  protected skipActionText(): boolean | undefined {
    return this.options.skipActionText;
  }
  /** @internal */
  protected skipAssetPipeline(): boolean | undefined {
    return this.options.skipAssetPipeline;
  }
  /** @internal */
  protected skipThruster(): boolean | undefined {
    return this.options.skipThruster;
  }
  /** @internal */
  protected skipEslint(): boolean | undefined {
    return this.options.skipEslint;
  }
  /** @internal */
  protected skipBrakeman(): boolean | undefined {
    return this.options.skipBrakeman;
  }
  /** @internal */
  protected skipBundlerAudit(): boolean | undefined {
    return this.options.skipBundlerAudit;
  }
  /** @internal */
  protected skipCi(): boolean | undefined {
    return this.options.skipCi;
  }
  /** @internal */
  skipDevcontainer(): boolean {
    return !this.options.devcontainer;
  }
  /** @internal */
  isDevcontainer(): boolean {
    return !!this.options.devcontainer;
  }
  /** @internal */
  protected skipKamal(): boolean | undefined {
    return this.options.skipKamal;
  }
  /** @internal */
  protected skipSolid(): boolean | undefined {
    return this.options.skipSolid;
  }
  /** @internal */
  protected trailsPrerelease(): boolean {
    return !!(this.options.dev || this.options.edge || this.options.main);
  }

  protected packageEntries(): PackageEntry[] {
    return [
      this.trailsPackageEntry(),
      this.assetPipelinePackageEntry(),
      this.databasePackageEntry(),
      this.javascriptPackageEntry(),
      this.hotwirePackageEntry(),
      this.cssPackageEntry(),
      this.cablePackageEntry(),
    ]
      .flat()
      .filter((entry) => entry != null)
      .filter(this._gemFilter);
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  protected databasePackageEntry(): PackageEntry | undefined {
    if (this.options.skipActiveRecord) return;

    const [gemName, gemVersion] = this.database.gem();
    const sqliteDriver = this.sqliteDriver ?? "better-sqlite3";
    if (this.database.name === "sqlite3" && sqliteDriver !== "better-sqlite3") {
      if (sqliteDriver !== "expo-sqlite") return;
      return PackageEntry.version(
        "expo-sqlite",
        "^15.0.0",
        `Use ${this.options.database} as the database for Active Record`,
      );
    }

    return PackageEntry.version(
      gemName,
      gemVersion,
      `Use ${this.options.database} as the database for Active Record`,
    );
  }

  /** @internal */
  protected assetPipelinePackageEntry(): PackageEntry | undefined {
    if (!this.skipAssetPipeline() || this.options.devServer === "in-process") {
      const name = "@blazetrails/vite-plugin-trails";
      const [entry] = this.trailsPackageEntry([name]);
      return entry ?? PackageEntry.floats(name, "The asset pipeline for Trails, served by Vite");
    }
  }

  /** @internal */
  protected trailsPackages(): string[] {
    const names = TRAILS_PACKAGES.filter(([, skip]) => !skip?.(this)).map(([name]) => name);
    if (!this.skipActiveRecord()) names.push(this.database.trailsPackage);
    return this.options.dev ? this.trailsDevDependencies(names) : names;
  }

  /**
   * @internal
   * @missingRailsArgs github — PERMANENT
   * @missingRailsArgs version — PERMANENT
   */
  trailsPackageEntry(names = this.trailsPackages()): PackageEntry[] {
    return names.map((name) => {
      let entry: PackageEntry;
      if (this.options.dev) {
        entry = PackageEntry.path(
          name,
          this.trailsDevPackages()[name],
          "Use local checkout of Trails",
        );
      } else if (this.options.edge) {
        entry = PackageEntry.github(
          name,
          "blazetrailsdev/trails",
          this.edgeBranch(),
          "Use specific branch of Trails",
        );
      } else if (this.options.main) {
        entry = PackageEntry.github(
          name,
          "blazetrailsdev/trails",
          "main",
          "Use main development branch of Trails",
        );
      } else {
        entry = PackageEntry.version(
          name,
          this.trailsVersionSpecifier(),
          'Bundle edge Trails instead: "@blazetrails/trails": "github:blazetrailsdev/trails#main"',
        );
      }
      if (this.packageManager === "pnpm" && entry.options.github != null) {
        entry.options.glob = `/packages/${name.replace("@blazetrails/", "")}`;
      }
      return entry;
    });
  }

  /**
   * @internal
   * @missingRailsCall floats — PERMANENT
   * @missingRailsCall using_importmap? — PERMANENT
   */
  protected javascriptPackageEntry(): PackageEntry | undefined {
    if (this.options.skipJavascript) return;

    if (this.options.javascript === "vite") {
      return this.trailsPackageEntry(["@blazetrails/vite-trails"])[0];
    }
  }

  /**
   * @internal
   * @missingRailsCall floats — PERMANENT
   */
  protected hotwirePackageEntry(): PackageEntry[] | undefined {
    if (this.options.skipHotwire) return;

    const [turboTrailsEntry] = this.trailsPackageEntry(["@blazetrails/turbo"]);

    const [stimulusTrailsEntry] = this.trailsPackageEntry(["@blazetrails/stimulus"]);

    return [turboTrailsEntry, stimulusTrailsEntry];
  }

  /**
   * @internal
   * @inventedArm replace — PERMANENT
   * @inventedArm if — PERMANENT
   */
  protected trailsVersionSpecifier(gemVersion = Trails.gemVersion()): string | string[] {
    if (gemVersion.segments().length === 3 || gemVersion.release().segments().length === 3) {
      const version = `${gemVersion}`.replace(/^(\d+\.\d+\.\d+)\.(?=[A-Za-z])/, "$1-");
      return gemVersion.isPrerelease() ? version : `~${version}`;
    } else {
      const patch = gemVersion.segments().slice(0, 3).join(".");
      return [`~${patch}`, `>=${gemVersion}`];
    }
  }

  /** @internal */
  protected usingImportmap(): boolean {
    return !this.options.skipJavascript && this.options.javascript === "importmap";
  }

  /** @internal */
  protected usingJsRuntime(): boolean {
    const { css } = this.options;
    return (
      !this.options.skipJavascript &&
      (!this.usingImportmap() || (!!css && !["tailwind", "sass"].includes(css)))
    );
  }

  /** @internal */
  protected usingNode(): boolean {
    return this.usingJsRuntime() && this.options.javascript !== "bun";
  }

  /** @internal */
  protected usingBun(): boolean {
    return this.usingJsRuntime() && this.options.javascript === "bun";
  }

  /** @internal */
  protected async captureCommand(
    command: string,
    pattern: RegExp | null = null,
  ): Promise<string | null | undefined> {
    try {
      const output = await rbFBackquote(command);
      if (pattern) {
        return output.match(pattern)?.[0];
      } else {
        return output;
      }
    } catch (e) {
      if (e instanceof SystemCallError) return null;
      throw e;
    }
  }

  /**
   * @internal
   * @missingRailsCall using_node? — PERMANENT
   */
  protected async nodeVersion(): Promise<string> {
    return await fetch(
      ENV,
      "NODE_VERSION",
      block(
        async () =>
          (await this.captureCommand("node --version", /\d+\.\d+\.\d+/)) || NODE_LTS_VERSION,
      ),
    );
  }

  /** @internal */
  protected async dockerfilePnpmVersion(): Promise<string> {
    return (await this.captureCommand("pnpm --version", /\d+\.\d+\.\d+/)) || "latest";
  }

  /** @internal */
  protected async isPnpmThroughCorepack(): Promise<boolean> {
    return this.usingNode() && `${await this.dockerfilePnpmVersion()}` >= "2";
  }

  /** @internal */
  protected async dockerfileBunVersion(): Promise<string> {
    return (await this.captureCommand("bun --version", /\d+\.\d+\.\d+/)) || BUN_VERSION;
  }

  /**
   * @internal
   * @missingRailsArgs join — PERMANENT
   */
  protected dockerfileBinfileFixups(): string[] {
    const shebangs = Dir.glob("bin/*")
      .map((file) => File.read(file).split(/(?<=\n)/)[0] ?? "")
      .join("");
    const rubies = [
      ...new Set([...shebangs.matchAll(/#!\/usr\/bin\/env (node.*)/g)].map((match) => match[1])),
    ];

    const binfixups = rubies
      .filter((ruby) => ruby !== "node")
      .map((ruby) => `sed -i 's/${regexpEscape(ruby)}$/node/' bin/*`);

    const hasCr = Dir.glob("bin/*").some((file) => File.read(file).includes("\r"));
    if (hasCr || (Gem.isWinPlatform() && binfixups.length > 0)) {
      binfixups.unshift('sed -i "s/\\r$//g" bin/*');
    }

    if (!Dir.glob("bin/*").every((file) => File.isExecutable(file))) {
      binfixups.unshift("chmod +x bin/*");
    }

    return binfixups;
  }

  /** @internal */
  protected dockerfileBasePackages(): string[] {
    const packages: Array<string | undefined> = ["curl"];

    if (!this.skipActiveRecord()) packages.push(this.database.basePackage);
    if (!this.skipActiveStorage()) packages.push("libvips");
    packages.push("libjemalloc2");

    return packages.filter((x) => x != null).sort();
  }

  /** @internal */
  protected dockerfileBuildPackages(): string[] {
    const packages: Array<string | undefined> = [
      "build-essential",
      "git",
      "pkg-config",
      "libyaml-dev",
    ];

    if (!this.skipActiveRecord()) packages.push(this.database.buildPackage);
    if (this.usingBun()) packages.push("unzip");

    if (this.usingNode()) {
      packages.push("node-gyp");

      packages.push("python-is-python3");
    }

    if (!this.skipActiveStorage()) packages.push("libvips");

    return packages.filter((x) => x != null).sort();
  }

  /** @internal */
  protected ciPackages(): string[] {
    const excluded = [
      "build-essential",
      "git",
      "pkg-config",
      "libyaml-dev",
      "unzip",
      "python-is-python3",
    ];
    return this.dockerfileBuildPackages().filter((p) => !excluded.includes(p));
  }

  /**
   * @internal
   * @missingRailsArgs floats — PERMANENT
   */
  protected cssPackageEntry(): PackageEntry | undefined {
    if (this.options.api) return;
    if (!this.options.css) return;

    if (!this.usingJsRuntime() && this.options.css === "tailwind") {
      return PackageEntry.floats("@tailwindcss/vite", "Use Tailwind CSS [https://tailwindcss.com]");
    }
  }

  /** @internal */
  override trailsCommand = async function (
    this: ActionsHost,
    command: string,
    commandOptions: TrailsCommandOptions = {},
  ): Promise<unknown> {
    if (this.options.quiet) commandOptions.capture = true;
    return await Actions.trailsCommand.call(this, command, commandOptions);
  };

  /** @internal */
  protected cablePackageEntry(): PackageEntry | undefined {
    if (!this.options.skipActionCable && this.options.skipSolid) {
      const comment = "Use Redis adapter to run Action Cable in production";
      return new PackageEntry("redis", ">= 4.0.1", comment, {}, true);
    }
  }

  /** @internal */
  dependsOnSystemTest(): boolean {
    return !(this.options.skipSystemTest || this.options.skipTest || this.options.api);
  }

  /** @internal */
  protected dependOnBootsnap(): boolean {
    return !this.options.skipBootsnap && !this.options.dev;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  protected trailsDevTools(): Record<string, string> {
    return Object.fromEntries(
      ["vite", "vitest"].map((name) => [
        name,
        File.join(Generators.TRAILS_DEV_PATH, "node_modules", name),
      ]),
    );
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  protected trailsDevDependencies(names: string[]): string[] {
    const packages = this.trailsDevPackages();
    const closure = new Set(names);
    for (const name of closure) {
      const manifest = File.join(packages[name], "package.json");
      const { dependencies = {} } = JSON.parse(File.read(manifest)) as {
        dependencies?: Record<string, string>;
      };
      for (const dependency of Object.keys(dependencies))
        if (Object.hasOwn(packages, dependency)) closure.add(dependency);
    }
    return [...closure];
  }

  /** @noRailsEquivalent PERMANENT */
  trailsDevPackages(): Record<string, string> {
    const packages = File.join(Generators.TRAILS_DEV_PATH, "packages");
    const out: Record<string, string> = {};
    for (const dir of Dir.children(packages).sort()) {
      const manifest = File.join(packages, dir, "package.json");
      if (!File.isExist(manifest)) continue;
      const { name } = JSON.parse(File.read(manifest)) as { name?: string };
      if (name?.startsWith("@blazetrails/")) out[name] = File.join(packages, dir);
    }
    return out;
  }

  protected async applyTrailsTemplate(): Promise<void> {
    try {
      if (this.trailsTemplate != null) await this.apply(this.trailsTemplate);
    } catch (e) {
      if (e instanceof ThorError || e instanceof LoadError || e instanceof Errno.ENOENT) {
        throw new Error(
          `The template [${this.trailsTemplate}] could not be loaded. Error: ${e.message}`,
        );
      }
      throw e;
    }
  }

  protected setDefaultAccessorsBang(): void {
    this.destinationRoot = File.expandPath(this.appPath, this.destinationRoot);

    if (typeof this.options.template === "string" && !/^https?:\/\//.test(this.options.template)) {
      const interpolated = this.options.template.replace(
        /\$(\w+)|\$\{(\w+)\}|%(\w+)%/g,
        (m, a, b, c) => ENV[a ?? b ?? c] ?? m,
      );
      this.trailsTemplate = File.expandPath(interpolated);
    } else {
      this.trailsTemplate = this.options.template;
    }
  }

  /** @internal */
  protected isInstall(): boolean {
    return !(this.options.skipInstall || this.options.pretend);
  }

  /**
   * @missingRailsArgs remove_file — PERMANENT
   * @internal
   */
  async targetTrailsPrerelease(selfCommand = "new"): Promise<void> {
    if (!(this.trailsPrerelease() && this.isInstall())) return;

    if (!File.isExist(File.expandPath("package.json", this.destinationRoot))) {
      await this.createFile(
        "package.json",
        `${JSON.stringify(
          { private: true, dependencies: JSON.parse(`{${this.trailsPackageEntry().join(",")}}`) },
          null,
          2,
        )}\n`,
      );
      if (this.packageManager === "pnpm") await this.template("pnpm-workspace.yaml");

      await this.runInstall();

      this._argv.splice(this._argv.indexOf(this.appPath), 1);
      this._argv.unshift(this.destinationRoot);
      await this.installCommand(`exec trails ${selfCommand} ${Shellwords.join(this._argv)}`);
      exit();
    } else {
      await this.removeFile("package.json");
      await this.removeFile("pnpm-lock.yaml");
      if (this.packageManager === "pnpm") await this.removeFile("pnpm-workspace.yaml");
    }
  }

  /** @internal */
  protected async runInstall(): Promise<void> {
    if (this.isInstall()) await this.installCommand("install");
  }

  /** @internal */
  protected async runJavascript(): Promise<void> {
    if (this.options.skipJavascript || !this.isInstall()) return;

    switch (this.options.javascript) {
      case "vite":
        await this.trailsCommand("vite:install");
        break;
      case "webpack":
      case "bun":
      case "esbuild":
      case "rollup":
        await this.trailsCommand(`javascript:install:${this.options.javascript}`);
        break;
    }
  }

  /** @internal */
  protected async runHotwire(): Promise<void> {
    if (this.options.skipHotwire || !this.isInstall()) return;

    await this.trailsCommand("turbo:install stimulus:install");
  }

  /** @internal */
  protected async runCss(): Promise<void> {
    if (!this.options.css || !this.isInstall()) return;

    if (!this.usingJsRuntime() && this.options.css === "tailwind") {
      await this.trailsCommand("tailwindcss:install");
    } else if (!this.usingJsRuntime() && this.options.css === "sass") {
      await this.trailsCommand("dartsass:install");
    } else {
      await this.trailsCommand(`css:install:${this.options.css}`);
    }
  }

  /**
   * @internal
   * @missingRailsCall bundle_command — PERMANENT
   */
  protected async runKamal(): Promise<void> {
    if (this.options.skipKamal || !this.isInstall()) return;

    await this.template("kamal-secrets.tt", ".kamal/secrets", { force: true });
    await this.template("config/deploy.yml", { force: true });
  }

  /** @internal */
  protected async runSolid(): Promise<void> {
    if (this.skipSolid() || !this.isInstall()) return;

    let commands = "solid-cache:install solid-queue:install";
    if (!this.skipActionCable()) commands += " solid-cable:install";

    await this.trailsCommand(commands);
  }

  /** @internal */
  protected async emptyDirectoryWithKeepFile(
    destination: string,
    config: { verbose?: boolean } = {},
  ): Promise<unknown> {
    await this.emptyDirectory(destination, config);
    return await this.keepFile(destination);
  }

  /** @internal */
  protected async keepFile(destination: string): Promise<unknown> {
    return this.keeps() ? await this.createFile(`${destination}/.keep`, "") : null;
  }

  /** @internal */
  protected async userDefaultBranch(): Promise<string> {
    return (this._userDefaultBranch ||=
      presence(((await this.captureCommand("git config init.defaultbranch")) as string).trim()) ||
      "main");
  }

  /** @internal */
  protected async gitInitCommand(): Promise<string> {
    if (isPresent(await this.captureCommand("git config init.defaultbranch"))) {
      return "git init";
    }

    const gitVersion = (await rbFBackquote("git --version")).match(/\d+\.\d+\.\d+/)?.[0];

    if (new Gem.Version(gitVersion!).compare(new Gem.Version("2.28.0"))! >= 0) {
      return "git init -b main";
    } else {
      return "git init && git symbolic-ref HEAD refs/heads/main";
    }
  }

  /** @internal */
  protected edgeBranch(): string {
    return (this.constructor as typeof AppBase).edgeBranch();
  }

  /** @internal */
  protected dockerfileChownDirectories(): string[] {
    const directories = ["log", "tmp"];

    if (!this.skipStorage()) directories.push("storage");
    if (!this.skipActiveRecord()) directories.push("db");

    return directories.sort();
  }

  /** @internal */
  get database(): Database {
    if (!this._database) this._database = Database.build(this.options.database ?? "sqlite3");
    return this._database;
  }
}

/** @noRailsEquivalent PERMANENT */
type TrailsPackage = [name: string, skip?: (generator: AppBase) => unknown];

/** @noRailsEquivalent PERMANENT */
const TRAILS_PACKAGES: TrailsPackage[] = [
  ["@blazetrails/trails"],
  ["@blazetrails/rackup"],
  ["@blazetrails/solid-cache", (g) => g.options.skipSolid],
  ["@blazetrails/solid-queue", (g) => g.options.skipSolid],
  ["@blazetrails/solid-cable", (g) => g.options.skipSolid || g.options.skipActionCable],
  ["@blazetrails/activerecord-cli"],
  ["@blazetrails/trails-tsc"],
  ["@blazetrails/image-processing", (g) => g.options.skipActiveStorage],
];

export class PackageEntry {
  name: string;
  version: string | string[] | null;
  comment: string | null;
  options: Record<string, string>;
  commentedOut: boolean;

  constructor(
    name: string,
    version: string | string[] | null,
    comment: string | null,
    options: Record<string, string> = {},
    commentedOut = false,
  ) {
    this.name = name;
    this.version = version;
    this.comment = comment;
    this.options = options;
    this.commentedOut = commentedOut;
  }

  static github(
    name: string,
    github: string,
    branch: string | null = null,
    comment: string | null = null,
  ): PackageEntry {
    if (branch) {
      return new this(name, null, comment, { github, branch });
    } else {
      return new this(name, null, comment, { github });
    }
  }

  static version(
    name: string,
    version: string | string[],
    comment: string | null = null,
  ): PackageEntry {
    return new this(name, version, comment);
  }

  static floats(name: string, comment: string | null = null): PackageEntry {
    return new this(name, null, comment);
  }

  static path(name: string, path: string, comment: string | null = null): PackageEntry {
    return new this(name, null, comment, { path });
  }

  /**
   * @inventedArm if — PERMANENT
   * @missingRailsArgs join — PERMANENT
   */
  toString(): string {
    const { github, branch, glob, path } = this.options;
    let specifier: string;
    if (github != null) {
      specifier = `github:${github}${branch ? `#${branch}` : ""}${glob ? `&path:${glob}` : ""}`;
    } else if (path != null) {
      specifier = `file:${path}`;
    } else if (this.version != null) {
      specifier = [this.version].flat().join(" ");
    } else {
      specifier = "*";
    }
    return `${JSON.stringify(this.name)}: ${JSON.stringify(specifier)}`;
  }
}
