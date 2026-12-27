import { wrap } from "@blazetrails/activesupport";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { block, fetch } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { isPlainHash, TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { BuildMonitor } from "./build-monitor.js";
import { DevServer as DeployDevServer } from "./deploy/dev-server.js";
import { File as DeployFile } from "./deploy/file.js";
import { DevServer, type DevServerOptions } from "./dev-server.js";
import { EmberCli } from "./ember-cli.js";
import { HtmlPage } from "./html-page/html-page.js";
import { PathSet, type PackageManager } from "./path-set.js";
import { Shell } from "./shell.js";

export type MountableApp = { call(env: RackEnv): RackResponse | Promise<RackResponse> };

export interface DeployStrategy {
  isMountable(): boolean;
  toRack(): MountableApp;
  indexHtml(): string | Promise<string>;
}

export type DeployStrategyClass = new (app: App) => DeployStrategy;

export interface AppOptions {
  path?: string | Pathname;
  silent?: boolean;
  watcher?: string;
  excludeEmberDeps?: string | string[];
  packageManager?: PackageManager;
  yarn?: boolean;
  bowerPath?: string;
  bundlerPath?: string;
  npmPath?: string;
  pnpmPath?: string;
  teePath?: string;
  yarnPath?: string;
  deploy?: DeployStrategyClass | Record<string, DeployStrategyClass>;
  devServer?: boolean | DevServerOptions;
}

export class App {
  readonly name: string;
  readonly options: AppOptions;
  readonly paths: PathSet;
  private readonly _shell: Shell;
  private readonly _buildMonitor: BuildMonitor;
  private _compiled?: boolean;
  private _prepared?: true;
  private _devServer?: DevServer;

  constructor(name: string, options: AppOptions = {}) {
    this.name = name;
    this.options = options;
    this.paths = new PathSet({
      app: this,
      environment: String(TopLevel.Trails!.env),
      trailsRoot: TopLevel.Trails!.root()!,
      emberCliRoot: EmberCli.root(),
    });
    this._shell = new Shell({
      paths: this.paths,
      env: this.envHash(),
      options,
    });
    this._buildMonitor = new BuildMonitor(name, this.paths);
  }

  rootPath(): Pathname {
    return this.paths.root();
  }

  distPath(): Pathname {
    return this.paths.dist();
  }

  cachedDirectories(): Pathname[] {
    return this.paths.cachedDirectories();
  }

  async compile(): Promise<boolean> {
    if (!this._compiled) {
      await this.prepare();
      const exitStatus = await this._shell.compile();
      await this._buildMonitor.checkBang();

      this._compiled = exitStatus.isSuccess() ?? false;
    }
    return this._compiled;
  }

  async build(): Promise<void> {
    if (!EmberCli.isSkip()) {
      if (this.isDevServer()) {
        await this.devServer().start();
      } else {
        await this.buildForEnvironment();

        await this._buildMonitor.waitBang();
      }
    }
  }

  async indexHtml({
    head,
    body,
    mountPoint = null,
  }: {
    head: string;
    body: string;
    mountPoint?: string | null;
  }): Promise<string> {
    const html = new HtmlPage.Renderer({
      head,
      body,
      content: this.remapToMountPoint(await this.deploy().indexHtml(), mountPoint),
    });

    return html.render();
  }

  async installDependencies(): Promise<void> {
    await this._shell.install();
  }

  async test(): Promise<boolean> {
    await this.prepare();

    return (await this._shell.test()).isSuccess() ?? false;
  }

  async checkForErrorsBang(): Promise<true> {
    return this._buildMonitor.checkBang();
  }

  isMountable(): boolean {
    return this.deploy().isMountable();
  }

  packageManager(): PackageManager {
    return this.paths.packageManager();
  }

  isYarn(): boolean {
    return this.paths.isYarn();
  }

  isPnpm(): boolean {
    return this.paths.isPnpm();
  }

  isBower(): boolean {
    return this.paths.bowerJson().isExist();
  }

  async nodeEngine(): Promise<string | null> {
    return this.packageJsonValue("engines", "node");
  }

  async packageManagerSpec(): Promise<string | null> {
    return this.packageJsonValue("packageManager");
  }

  toRack(): ReturnType<DeployStrategy["toRack"]> {
    return this.deploy().toRack();
  }

  devServer(): DevServer {
    return (this._devServer ??= new DevServer({
      name: this.name,
      paths: this.paths,
      shell: this._shell,
      options: this.devServerOptions(),
    }));
  }

  isDevServer(): boolean {
    const strategy = this.deployStrategy();

    return typeof strategy === "function" && rbModAncestors(strategy).includes(DeployDevServer);
  }

  /** @internal */
  private async packageJsonValue(...keys: string[]): Promise<string | null> {
    const packageJson = this.paths.packageJson();

    try {
      if (packageJson.isExist()) {
        let value: unknown = JSON.parse(await packageJson.read());
        for (const key of keys) value = (value as Record<string, unknown> | null)?.[key];
        return (value ?? null) as string | null;
      }
      return null;
    } catch (error) {
      if (!(error instanceof JSON.ParserError)) throw error;
      return null;
    }
  }

  /** @internal */
  private isDevelopment(): boolean {
    return this.env() === "development";
  }

  /** @internal */
  private isTest(): boolean {
    return this.env() === "test";
  }

  /** @internal */
  private remapToMountPoint(html: string, mountPoint: string | null): string {
    const prefix = chomp(mountPoint ?? "", "/");

    if (prefix === "" || !this.paths.isVite()) {
      return html;
    }

    const alreadyMounted = regexpEscape(prefix.replace(/^\//, ""));

    return html.replace(
      new RegExp(`(\\s)(src|href)=(["'])/(?!/)(?!${alreadyMounted}/)`, "gi"),
      (_match, space: string, attribute: string, quote: string) =>
        `${space}${attribute}=${quote}${prefix}/`,
    );
  }

  /** @internal */
  private deploy(): DeployStrategy {
    return new (this.deployStrategy())(this);
  }

  /** @internal */
  private deployStrategy(): DeployStrategyClass {
    const strategy = Object.hasOwn(this.options, "deploy") ? this.options.deploy! : {};

    if (isPlainHash(strategy)) {
      return fetch<DeployStrategyClass>(
        strategy,
        this.trailsEnv(),
        block(() => this.defaultDeployStrategy()),
      );
    } else {
      return strategy;
    }
  }

  /** @internal */
  private defaultDeployStrategy(): DeployStrategyClass {
    if (this.isDevelopment() && this.paths.isVite() && this.isDevServerEnabled()) {
      return DeployDevServer;
    } else {
      return DeployFile;
    }
  }

  /** @internal */
  private devServerOption(): boolean | DevServerOptions {
    return Object.hasOwn(this.options, "devServer") ? this.options.devServer! : true;
  }

  /** @internal */
  private isDevServerEnabled(): boolean {
    return this.devServerOption() !== false;
  }

  /** @internal */
  private devServerOptions(): DevServerOptions {
    const option = this.devServerOption();

    if (isPlainHash(option)) {
      return option;
    } else {
      return {};
    }
  }

  /** @internal */
  private trailsEnv(): string {
    return String(TopLevel.Trails!.env);
  }

  /** @internal */
  private env(): string {
    return EmberCli.env();
  }

  /** @internal */
  private async buildForEnvironment(): Promise<void> {
    if (this.isDevelopment()) {
      if (this.paths.isVite()) {
        await this.compile();
      } else {
        await this.buildAndWatch();
      }
    } else if (this.isTest()) {
      await this.compile();
    }
  }

  /** @internal */
  private async buildAndWatch(): Promise<void> {
    await this.prepare();
    await this._shell.buildAndWatch();
  }

  /** @internal */
  private async prepare(): Promise<true> {
    if (!this._prepared) {
      await this._buildMonitor.reset();
      this._prepared = true;
    }
    return this._prepared;
  }

  /** @internal */
  private excludedEmberDeps(): string {
    return wrap(this.options.excludeEmberDeps).join("?");
  }

  /** @internal */
  private envHash(): Record<string, string | undefined> {
    const vars: Record<string, string | undefined> = { ...ENV };
    vars["TRAILS_ENV"] = String(TopLevel.Trails!.env);
    vars["EXCLUDE_EMBER_ASSETS"] = this.excludedEmberDeps();
    if (this.paths.gemfile().isExist()) vars["BUNDLE_GEMFILE"] = this.paths.gemfile().toString();
    return vars;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => App, null, "EmberCli::App"]]);
