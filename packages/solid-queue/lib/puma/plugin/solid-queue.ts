import { isPresent } from "@blazetrails/activesupport";
import { DSL, LogWriter, Plugin, type Launcher } from "@blazetrails/rackup";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFFork, rbForkPayload } from "@blazetrails/ruby-compat/kernel-fork";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { exitBang } from "@blazetrails/ruby-compat/process-adapter";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Supervisor } from "../../index.js";

declare module "@blazetrails/rackup" {
  interface DSL {
    solidQueueMode(mode?: string): void;
  }
}

DSL.prototype.solidQueueMode = function (this: DSL, mode = "fork"): void {
  this.options.solidQueueMode = String(mode).replace(/^:/, "");
};

interface ForkPayload {
  solidQueueInPuma: { boot: string; pumaPid: number };
}

/** @noRailsEquivalent PERMANENT */
export class SolidQueuePlugin extends Plugin {
  pumaPid: number | null = null;
  solidQueuePid: number | null = null;
  logWriter: LogWriter | null = null;
  solidQueueSupervisor: Supervisor | null = null;

  override start(launcher: Launcher): void {
    this.logWriter = launcher.logWriter;
    this.pumaPid = Process.pid;

    if (launcher.options.solidQueueMode === "async") {
      this.startAsync(launcher);
    } else {
      this.startForked(launcher);
    }
  }

  /** @internal */
  private startForked(launcher: Launcher): void {
    this.inBackground(() => this.monitorSolidQueue());

    launcher.events.afterBooted(() => {
      this.solidQueuePid = rbFFork(new URL(import.meta.url).pathname, {
        solidQueueInPuma: {
          boot: String(TopLevel.Trails!.root()!.join("config/environment")),
          pumaPid: this.pumaPid!,
        },
      } satisfies ForkPayload);
    });

    launcher.events.afterStopped(() => this.stopSolidQueueFork());
    launcher.events.beforeRestart(() => this.stopSolidQueueFork());
  }

  /** @internal */
  private startAsync(launcher: Launcher): void {
    launcher.events.afterBooted(() => this.startSolidQueue({ mode: "async", standalone: false }));

    launcher.events.afterStopped(() => this.solidQueueSupervisor?.stop());

    launcher.events.beforeRestart(async () => {
      await this.solidQueueSupervisor?.stop();
      await this.startSolidQueue({ mode: "async", standalone: false });
    });
  }

  /** @internal */
  async startSolidQueue(options: { [key: string]: unknown } = {}): Promise<void> {
    this.solidQueueSupervisor = await Supervisor.start(options);
  }

  /** @internal */
  private async stopSolidQueueFork(): Promise<void> {
    if (!this.solidQueuePid) return;

    try {
      Process.waitpid(this.solidQueuePid, Process.WNOHANG);
      this.log("Stopping Solid Queue...");
      Process.kill("INT", this.solidQueuePid);
      await Process.wait(this.solidQueuePid);
    } catch (error) {
      if (!(error instanceof Errno.ECHILD || error instanceof Errno.ESRCH)) throw error;
    }
  }

  /** @internal */
  monitorPuma(): Promise<void> {
    return this.monitor("isPumaDead", "Detected Puma has gone away, stopping Solid Queue...");
  }

  /** @internal */
  private monitorSolidQueue(): Promise<void> {
    return this.monitor(
      "isSolidQueueForkDead",
      "Detected Solid Queue has gone away, stopping Puma...",
    );
  }

  /** @internal */
  private async monitor(
    processDead: "isPumaDead" | "isSolidQueueForkDead",
    message: string,
  ): Promise<void> {
    for (;;) {
      if (this[processDead]()) {
        this.log(message);
        Process.kill("INT", Process.pid);
        break;
      }
      await rbFSleep(2);
    }
  }

  /** @internal */
  private isSolidQueueForkDead(): boolean {
    try {
      if (this.isSolidQueueStarted()) {
        Process.waitpid(this.solidQueuePid!, Process.WNOHANG);
      }
      return false;
    } catch (error) {
      if (error instanceof Errno.ECHILD || error instanceof Errno.ESRCH) return true;
      throw error;
    }
  }

  /** @internal */
  private isSolidQueueStarted(): boolean {
    return isPresent(this.solidQueuePid);
  }

  /** @internal */
  private isPumaDead(): boolean {
    return Process.ppid !== this.pumaPid;
  }

  /** @internal */
  private log(message: string): void {
    try {
      this.logWriter!.log(message);
    } catch (error) {
      if (
        !(
          error instanceof Errno.EIO ||
          error instanceof Errno.EPIPE ||
          error instanceof Errno.EBADF
        )
      )
        throw error;
    }
  }
}

Plugin.create("solid_queue", SolidQueuePlugin);

/** @inventedArm import — PERMANENT */
const forked = (rbForkPayload() as Partial<ForkPayload> | null)?.solidQueueInPuma;
if (forked != null) {
  const { boot, pumaPid } = forked;
  await import((await File.isExistAsync(`${boot}.ts`)) ? `${boot}.ts` : `${boot}.js`);
  const plugin = new SolidQueuePlugin();
  plugin.pumaPid = pumaPid;
  plugin.logWriter = new LogWriter();
  new Thread(() => plugin.monitorPuma());
  await plugin.startSolidQueue({ mode: "fork" });

  exitBang(0);
}
