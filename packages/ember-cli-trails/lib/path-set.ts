import {
  isBlank,
  isPresent,
  stripHeredoc,
  withIndifferentAccess,
  type HashWithIndifferentAccess,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { App } from "./app.js";
import { EmberCli } from "./ember-cli.js";
import { DependencyError } from "./errors.js";
import { Helpers } from "./helpers.js";

export type PackageManager = "npm" | "yarn" | "pnpm";

export class PathSet {
  static readonly PACKAGE_MANAGERS: readonly PackageManager[] = Object.freeze([
    "npm",
    "yarn",
    "pnpm",
  ] as const);

  static readonly VITE_CONFIG_FILES: readonly string[] = Object.freeze([
    "vite.config.js",
    "vite.config.mjs",
    "vite.config.cjs",
    "vite.config.ts",
    "vite.config.mts",
    "vite.config.cts",
  ]);

  static readonly INSTALL_INSTRUCTIONS: Readonly<Record<string, string>> = Object.freeze({
    yarn: "https://yarnpkg.com/lang/en/docs/install/",
    pnpm: "https://pnpm.io/installation",
  });

  private readonly app: Pick<App, "name" | "options">;
  private readonly trailsRoot: Pathname;
  private readonly environment: string;
  private readonly emberCliRoot: Pathname;
  private _tmp?: Pathname;
  private _log?: Pathname;
  private _dist?: Pathname;
  private _gemfile?: Pathname;
  private _packageJson?: Pathname;
  private _ember?: Pathname;
  private _vite?: Pathname;
  private _lockfile?: Pathname;
  private _buildErrorFile?: Pathname;
  private _bower?: Pathname | null;
  private _bowerComponents?: Pathname;
  private _npm?: Pathname | null;
  private _yarn?: Pathname | null;
  private _pnpm?: Pathname | null;
  private _nodeModules?: Pathname;
  private _packageManager?: PackageManager;
  private _tee?: Pathname | null;
  private _bundler?: Pathname | null;

  constructor({
    app,
    trailsRoot,
    emberCliRoot,
    environment,
  }: {
    app: Pick<App, "name" | "options">;
    trailsRoot: Pathname;
    emberCliRoot: Pathname;
    environment: string;
  }) {
    this.app = app;
    this.trailsRoot = trailsRoot;
    this.environment = environment;
    this.emberCliRoot = emberCliRoot;
  }

  root(): Pathname {
    const path = fetch(
      this.appOptions(),
      "path",
      block(() => this.defaultRoot()),
    ) as string | Pathname;
    const pathname = new Pathname(path);
    if (pathname.isAbsolute()) {
      return pathname;
    } else {
      return this.trailsRoot.join(path);
    }
  }

  tmp(): Pathname {
    if (this._tmp === undefined) {
      const tmp = this.root().join("tmp");
      FileUtils.mkpath(tmp);
      this._tmp = tmp;
    }
    return this._tmp;
  }

  log(): Pathname {
    return (this._log ??= this.logs().join(`ember-${this.appName()}.${this.environment}.log`));
  }

  dist(): Pathname {
    if (this._dist === undefined) {
      const dist = this.emberCliRoot.join("apps", this.appName());
      FileUtils.mkpath(dist);
      this._dist = dist;
    }
    return this._dist;
  }

  gemfile(): Pathname {
    return (this._gemfile ??= this.root().join("Gemfile"));
  }

  packageJson(): Pathname {
    return (this._packageJson ??= this.root().join("package.json"));
  }

  bowerJson(): Pathname {
    return this.root().join("bower.json");
  }

  isVite(): boolean {
    return PathSet.VITE_CONFIG_FILES.some((config) => this.root().join(config).isExist());
  }

  ember(): Pathname {
    if (this._ember === undefined) {
      const path = this.root().join("node_modules", "ember-cli", "bin", "ember");
      if (!path.isExecutable()) {
        throw new DependencyError(
          stripHeredoc(`              No \`ember-cli\` executable found for \`${this.appName()}\`.

              Install it:

                  $ cd ${this.root()}
                  $ ${this.packageManager()} install

`),
        );
      }
      this._ember = path;
    }
    return this._ember;
  }

  vite(): Pathname {
    if (this._vite === undefined) {
      const path = this.root().join("node_modules", ".bin", "vite");
      if (!path.isExecutable()) {
        throw new DependencyError(
          stripHeredoc(`              No \`vite\` executable found for \`${this.appName()}\`.

              Install it:

                  $ cd ${this.root()}
                  $ ${this.packageManager()} install

`),
        );
      }
      this._vite = path;
    }
    return this._vite;
  }

  lockfile(): Pathname {
    return (this._lockfile ??= this.tmp().join("build.lock"));
  }

  buildErrorFile(): Pathname {
    return (this._buildErrorFile ??= this.tmp().join("error.txt"));
  }

  bower(): Pathname | null {
    if (this._bower == null) {
      const bowerPath = this.pathForExecutable("bower");
      if (this.bowerJson().isExist() && (isBlank(bowerPath) || !bowerPath!.isExecutable())) {
        throw new DependencyError(
          stripHeredoc(`                Bower is required by EmberCLI

                Install it with:

                    $ npm install -g bower

`),
        );
      }
      this._bower = bowerPath;
    }
    return this._bower;
  }

  bowerComponents(): Pathname {
    return (this._bowerComponents ??= this.root().join("bower_components"));
  }

  npm(): Pathname | null {
    return (this._npm ??= this.pathForExecutable("npm"));
  }

  /** @missingRailsCall yarn? — PERMANENT */
  yarn(): Pathname | null {
    if (this.isYarn()) {
      return (this._yarn ??= this.packageManagerExecutable("yarn"));
    }
    return null;
  }

  pnpm(): Pathname | null {
    if (this.isPnpm()) {
      return (this._pnpm ??= this.packageManagerExecutable("pnpm"));
    }
    return null;
  }

  nodeModules(): Pathname {
    return (this._nodeModules ??= this.root().join("node_modules"));
  }

  packageManager(): PackageManager {
    if (this._packageManager === undefined) {
      const requested = this.appOptions().get("packageManager");

      if (isPresent(requested)) {
        const name = requested as PackageManager;
        if (!PathSet.PACKAGE_MANAGERS.includes(name)) {
          throw new ArgumentError(
            `Unsupported package manager ${rbInspect(requested)} for ` +
              `\`${this.appName()}\`; use one of ${rbInspect(PathSet.PACKAGE_MANAGERS)}`,
          );
        }
        this._packageManager = name;
      } else if (isPresent(this.appOptions().get("yarn"))) {
        EmberCli.deprecator().warn(
          `The \`yarn\` option of the \`${this.appName()}\` Ember application is ` +
            `deprecated; configure it with \`packageManager: "yarn"\` instead`,
        );

        this._packageManager = "yarn";
      } else if (isPresent(this.appOptions().get("yarnPath"))) {
        this._packageManager = "yarn";
      } else if (isPresent(this.appOptions().get("pnpmPath"))) {
        this._packageManager = "pnpm";
      } else {
        this._packageManager = "npm";
      }
    }
    return this._packageManager;
  }

  isYarn(): boolean {
    return this.packageManager() === "yarn";
  }

  isPnpm(): boolean {
    return this.packageManager() === "pnpm";
  }

  tee(): Pathname | null {
    return (this._tee ??= this.pathForExecutable("tee"));
  }

  bundler(): Pathname | null {
    return (this._bundler ??= this.pathForExecutable("bundler"));
  }

  cachedDirectories(): Pathname[] {
    return [this.nodeModules(), this.bowerJson().isExist() ? this.bowerComponents() : null].filter(
      (directory) => directory != null,
    );
  }

  /** @internal */
  private pathForExecutable(command: string): Pathname | null {
    const path = fetch(
      this.appOptions(),
      `${command}Path`,
      block(() => this.which(command)),
    ) as string | Pathname | null;

    if (isPresent(path)) {
      return new Pathname(path!);
    }
    return null;
  }

  /** @internal */
  private packageManagerExecutable(name: PackageManager): Pathname | null {
    const path = this.pathForExecutable(name);
    if (!File.isExecutable(path?.toString() ?? "")) {
      throw new DependencyError(
        stripHeredoc(`              EmberCLI has been configured to install NodeJS dependencies with ${name}, but the ${name} executable is unavailable.

              Install it by following the instructions at ${fetch(PathSet.INSTALL_INSTRUCTIONS, name)}

`),
      );
    }
    return path;
  }

  /** @internal */
  private appName(): string {
    return this.app.name;
  }

  /** @internal */
  private appOptions(): HashWithIndifferentAccess<unknown> {
    return withIndifferentAccess({ ...this.app.options });
  }

  /** @internal */
  private which(executable: string): string | null {
    return Helpers.which(executable);
  }

  /** @internal */
  private logs(): Pathname {
    const logs = this.trailsRoot.join("log");
    FileUtils.mkpath(logs);
    return logs;
  }

  /** @internal */
  private defaultRoot(): Pathname {
    return this.trailsRoot.join(this.appName());
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PathSet, null, "EmberCli::PathSet"]]);
