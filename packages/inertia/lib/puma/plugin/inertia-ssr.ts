import { Plugin, type Launcher, type LogWriter } from "@blazetrails/rackup";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbFSpawn } from "@blazetrails/ruby-compat/kernel-fork";
import { HTTP } from "@blazetrails/ruby-compat/net/http";
import { OpenTimeout, ReadTimeout } from "@blazetrails/ruby-compat/net/protocol";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Process } from "@blazetrails/ruby-compat/process";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { Shellwords } from "@blazetrails/ruby-compat/shellwords";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbFSleep, type Thread } from "@blazetrails/ruby-compat/thread";
import { URI } from "@blazetrails/ruby-compat/uri";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Configuration, InertiaRails, SSR } from "../../index.js";

type Status = InstanceType<typeof Process.Status>;

const BOOT_TIMEOUT = 30;
const STOP_GRACE = 5;
const REAPED = ":reaped";

/** @noRailsEquivalent PERMANENT */
export class InertiaSsrPlugin extends Plugin {
  /** @internal */
  private _logWriter!: LogWriter;
  /** @internal */
  private _running = false;
  /** @internal */
  private _bootSignal!: Queue<boolean>;
  /** @internal */
  private _pid: number | null = null;
  /** @internal */
  private _waiter?: Thread<Promise<Status | null>>;

  /** @noRailsEquivalent PERMANENT */
  override start(launcher: Launcher): void {
    this._logWriter = launcher.logWriter;
    this._running = true;
    this._bootSignal = new Queue();

    this.inBackground(async () => {
      await this._bootSignal.pop();
      await this.runSsrLoop();
    });

    const events = launcher.events;

    events.afterBooted(() => this._bootSignal.push(true));
    events.afterStopped(() => this.stopSsr());
    events.beforeRestart(() => this.stopSsr());
  }

  /** @noRailsEquivalent PERMANENT */
  async runSsrLoop(): Promise<void> {
    if (await this.isViteDevServerRunning()) return;

    const bundle = await this.resolveBundle();
    if (bundle == null) return;

    const command = [...Shellwords.shellwords(await this.resolveRuntime()), bundle];
    const uri = URI.parse(this.resolveBaseUrl());
    let consecutiveCrashes = 0;
    let delay = 1;

    while (this._running) {
      if (await this.isViteDevServerRunning()) break;

      try {
        this._pid = await rbFSpawn({}, command[0], ...command.slice(1));
        this._waiter = Process.detach(this._pid);
      } catch (e) {
        if (!(e instanceof Errno.ENOENT)) throw e;
        this.log(`! Inertia SSR: '${command[0]}' not found in PATH`);
        break;
      }

      const boot = await this.waitForBoot(uri);
      const outcome = boot[0];
      let status = boot[1];

      switch (outcome) {
        case "ready":
          this.log(`* Inertia SSR: server ready (pid: ${this._pid})`);
          consecutiveCrashes = 0;
          delay = 1;
          break;
        case "timeout":
          this.log(`! Inertia SSR: server failed to respond within ${BOOT_TIMEOUT}s`);
          break;
      }

      status ??= await this.waitForExit();
      if (!this._running) break;

      consecutiveCrashes += 1;
      if (consecutiveCrashes >= 10) {
        this.log("! Inertia SSR: too many crashes, giving up");
        break;
      }

      this.log(
        `! Inertia SSR: process exited (status: ${this.describe(status!)}), restarting in ${delay}s...`,
      );
      await rbFSleep(delay);
      delay = Math.min(delay * 2, 16);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async stopSsr(): Promise<void> {
    try {
      this._running = false;
      if (!(this._pid != null && this._waiter?.isAlive())) return;

      await this.requestShutdown();
      if ((await this.waitForExit(STOP_GRACE)) == null) await this.forceKill();
    } catch (e) {
      if (!(e instanceof Errno.ESRCH)) throw e;
    } finally {
      this._pid = null;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async requestShutdown(): Promise<void> {
    try {
      const uri = URI.parse(this.resolveBaseUrl());
      await HTTP.start(
        uri.host!,
        uri.port as number | null,
        { openTimeout: 2, readTimeout: 5 },
        (http) => http.post("/shutdown", ""),
      );
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      Process.kill("TERM", this._pid!);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async waitForBoot(
    uri: ReturnType<typeof URI.parse>,
  ): Promise<["stopping" | "exited" | "ready" | "timeout", Status | typeof REAPED | null]> {
    for (let i = 0; i < BOOT_TIMEOUT; i++) {
      if (!this._running) return ["stopping", null];

      if (!this._waiter!.isAlive()) return ["exited", await this.exitStatus()];

      try {
        await HTTP.start(
          uri.host!,
          uri.port as number | null,
          { openTimeout: 1, readTimeout: 1 },
          (http) => http.get("/health"),
        );
        return ["ready", null];
      } catch (e) {
        if (!(
          e instanceof Errno.ECONNREFUSED ||
          e instanceof Errno.EADDRNOTAVAIL ||
          e instanceof OpenTimeout ||
          e instanceof ReadTimeout
        ))
          throw e;
        await rbFSleep(1);
      }
    }
    return ["timeout", null];
  }

  /** @noRailsEquivalent PERMANENT */
  async waitForExit(seconds: number | null = null): Promise<Status | typeof REAPED | null> {
    if ((await this._waiter!.join(seconds)) == null) return null;

    return this.exitStatus();
  }

  /** @noRailsEquivalent PERMANENT */
  async forceKill(): Promise<Status | typeof REAPED> {
    Process.kill("KILL", this._pid!);
    await this._waiter!.join();
    return this.exitStatus();
  }

  /** @noRailsEquivalent PERMANENT */
  async exitStatus(): Promise<Status | typeof REAPED> {
    return (await this._waiter!.value()) ?? REAPED;
  }

  /** @noRailsEquivalent PERMANENT */
  describe(status: Status | typeof REAPED): number | string {
    if (status === REAPED) return "unknown";

    return status.exitstatus() ?? `signal ${status.termsig()}`;
  }

  /** @noRailsEquivalent PERMANENT */
  async resolveRuntime(): Promise<string> {
    return (
      (InertiaRails.configuration().ssrRuntime as string | null) ?? (await this.detectRuntime())
    );
  }

  /** @noRailsEquivalent PERMANENT */
  async detectRuntime(): Promise<string> {
    const root =
      (constDefined(TopLevel, "Trails") ? TopLevel.Trails!.root() : null) ??
      new Pathname(Dir.pwd());
    if (
      (await File.isExistAsync(String(root.join("bun.lockb")))) ||
      (await File.isExistAsync(String(root.join("bun.lock"))))
    ) {
      return "bun";
    } else if (await File.isExistAsync(String(root.join("deno.lock")))) {
      return "deno";
    } else {
      return "node";
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async resolveBundle(): Promise<string | null> {
    const config = InertiaRails.configuration();

    if (config.ssrBundle) {
      for (const path of [config.ssrBundle as string | string[]].flat()) {
        if (await File.isExistAsync(path)) return path;
      }
      return null;
    }

    const patterns = ["ssr/*.js", "public/assets-ssr/*.js"];
    if (constDefined(TopLevel, "ViteAssets")) {
      const ssrDir = (
        constGet(TopLevel, "ViteAssets") as { config(): { ssrOutputDir: string } }
      ).config().ssrOutputDir;
      if (ssrDir != null) patterns.unshift(File.join(String(ssrDir), "*.js"));
    }

    for (const pattern of patterns) {
      const candidates = Dir.glob(pattern);
      if (candidates.length > 0) return candidates[0];
    }

    return null;
  }

  /** @noRailsEquivalent PERMANENT */
  resolveBaseUrl(): string {
    const url = InertiaRails.configuration().ssrUrl as string | null;
    if (url != null) {
      return url.replace(/\/(render|__inertia_ssr)$/, "");
    } else {
      return Configuration.DEFAULT_SSR_URL;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  isViteDevServerRunning(): Promise<boolean> {
    return SSR.isViteDevServerRunning();
  }

  /** @noRailsEquivalent PERMANENT */
  log(message: string): void {
    this._logWriter.log(message);
  }
}

Plugin.create("inertia_ssr", InertiaSsrPlugin);
