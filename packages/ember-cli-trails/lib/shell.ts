import { isPresent } from "@blazetrails/activesupport";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { STDERR as $stderr, STDOUT as $stdout } from "@blazetrails/ruby-compat/io";
import { rbFSpawn } from "@blazetrails/ruby-compat/kernel-fork";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { File } from "@blazetrails/ruby-compat/file";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { atExit, exit } from "@blazetrails/ruby-compat/process-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import type { Thread } from "@blazetrails/ruby-compat/thread";
import { Command } from "./command.js";
import { DependencyError } from "./errors.js";
import type { PathSet } from "./path-set.js";
import { Runner } from "./runner.js";

type Status = InstanceType<typeof Process.Status>;

type Redirects = Exclude<Parameters<typeof rbFSpawn>[2], string>;

export class Shell {
  private readonly paths: PathSet;
  private readonly env: Record<string, string | undefined>;
  private readonly ember: Command;
  private readonly _monitor = new Monitor();
  private readonly _onExit: () => void;
  protected readonly options: object | null = null;
  private devServerPid: number | null = null;
  private pid: number | null = null;

  constructor({
    paths,
    env = {},
    options = {},
  }: {
    paths: PathSet;
    env?: Record<string, string | undefined>;
    options?: object;
  }) {
    this.paths = paths;
    this.env = env;
    this.ember = new Command({
      paths,
      options,
    });
    this._onExit = atExit(() => this.stop());
  }

  async compile(): Promise<Status> {
    return this.runBang(this.ember.build());
  }

  async buildAndWatch(): Promise<void> {
    await this._monitor.synchronize(async () => {
      if (!this.isRunning()) {
        this.lockBuildfile();
        this.pid = await this.spawn(this.ember.build({ watch: true }), {
          err: this.paths.buildErrorFile().toString(),
        });
        this.detach();
      }
    });
  }

  async startDevServer({ host, port }: { host: string; port: number }): Promise<number> {
    if (!this.isDevServerRunning()) {
      this.devServerPid = await this.spawn(this.ember.devServer({ host, port }), {
        out: [this.paths.log().toString(), "a"],
        err: [":child", ":out"],
        pgroup: true,
      });
      Process.detach(this.devServerPid);
    }

    return this.devServerPid!;
  }

  isDevServerRunning(): boolean {
    return this.isProcessRunning(this.devServerPid);
  }

  stop(): void {
    if (isPresent(this.pid)) {
      this.signal(this.pid!);
      this.pid = null;
    }

    if (isPresent(this.devServerPid)) {
      this.signal(-this.devServerPid!);
      this.devServerPid = null;
    }
  }

  async install(): Promise<void> {
    if (this.paths.gemfile().isExist()) {
      await this.runBang(`${this.executable(this.paths.bundler())} install`);
    }

    if (await this.isInvalidEmberDependencies()) {
      await this.cleanEmberDependenciesBang();
    }

    switch (this.paths.packageManager()) {
      case "yarn":
        await this.runBang(`${this.executable(this.paths.yarn())} install`);
        break;
      case "pnpm":
        await this.runBang(`${this.executable(this.paths.pnpm())} install`);
        break;
      default: {
        const npm = this.executable(this.paths.npm());
        await this.runBang(`${npm} prune && ${npm} install`);
      }
    }

    if (this.paths.bowerJson().isExist()) {
      const bower = this.executable(this.paths.bower());
      await this.runBang(`${bower} prune && ${bower} install`);
    }
  }

  async test(): Promise<Status> {
    return this.run(this.ember.test());
  }

  run(command: string): Promise<Status> {
    return this.runner().run(command);
  }

  runBang(command: string): Promise<Status> {
    return this.runner().runBang(command);
  }

  /** @internal */
  private executable(path: unknown): string {
    return Shellwords.escape(rbObjAsString(path));
  }

  /** @internal */
  private async isInvalidEmberDependencies(): Promise<boolean> {
    try {
      return !(await this.run(`${this.executable(this.paths.ember())} version`)).isSuccess();
    } catch (error) {
      if (!(error instanceof DependencyError)) throw error;
      return false;
    }
  }

  /** @internal */
  private async cleanEmberDependenciesBang(): Promise<void> {
    for (const directory of this.emberDependencyDirectories()) {
      for (const child of await directory.children()) await child.rmtree();
    }
  }

  /** @internal */
  private emberDependencyDirectories(): Pathname[] {
    return [this.paths.nodeModules(), this.paths.bowerComponents()].filter((directory) =>
      directory.isExist(),
    );
  }

  /** @internal */
  private async spawn(command: string, redirects: Redirects): Promise<number> {
    return (
      (await rbFSpawn(this.env, command, { chdir: this.paths.root().toString(), ...redirects })) ||
      exit(1)
    );
  }

  /** @internal */
  private signal(processId: number): number | null {
    try {
      return Process.kill("INT", processId);
    } catch (error) {
      if (!(error instanceof Errno.ESRCH || error instanceof Errno.EPERM)) throw error;
      return null;
    }
  }

  /** @internal */
  private runner(): Runner {
    return new Runner({
      options: { chdir: this.paths.root().toString() },
      out: [$stdout, this.paths.log().open("a") as File],
      err: [$stderr],
      env: this.env,
    });
  }

  /** @internal */
  private isRunning(): boolean {
    return this.isProcessRunning(this.pid);
  }

  /** @internal */
  private isProcessRunning(processId: number | null): boolean {
    try {
      return isPresent(processId) && Process.getpgid(processId!) != null;
    } catch (error) {
      if (!(error instanceof Errno.ESRCH)) throw error;
      return false;
    }
  }

  /** @internal */
  private lockBuildfile(): void {
    FileUtils.touch(this.paths.lockfile());
  }

  /** @internal */
  private detach(): Thread<unknown> {
    return Process.detach(this.pid!);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Shell, null, "EmberCli::Shell"]]);
