import { TopLevel, included, isPresent } from "@blazetrails/activesupport";
import { classModule } from "@blazetrails/ruby-compat/include";
import type { PipeIO } from "@blazetrails/ruby-compat/io";
import { rbFFork } from "@blazetrails/ruby-compat/kernel-fork";
import { rbModName, rbModAttrReader } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { exitBang, onSignal } from "@blazetrails/ruby-compat/process-adapter";
import { Thread } from "@blazetrails/ruby-compat/thread";

interface SupervisedHost {
  name: string;
  _supervisor: { id?: unknown; pid: number } | null;
  supervisor: { id?: unknown; pid: number } | null;
  _bootGuard: object;
  _configuredProcess?: { attributes: unknown };
  stop(): unknown;
  procline(string: string): void;
  isSupervised(): boolean;
}

export class Supervised {
  static readonly [classModule] = true;

  static [included](base: object): void {
    rbModAttrReader(base as never, "supervisor");
  }

  supervisedBy(this: SupervisedHost, process: { pid: number }): void {
    this._supervisor = process;
  }

  /** @internal */
  setProcline(this: SupervisedHost): void {
    this.procline("waiting");
  }

  /** @internal */
  isSupervisorWentAway(this: SupervisedHost): boolean {
    return this.isSupervised() && this.supervisor!.pid !== Process.ppid;
  }

  /** @internal */
  isSupervised(this: SupervisedHost): boolean {
    return isPresent(this.supervisor);
  }

  /** @internal */
  createFork(this: SupervisedHost, _block: () => Promise<void>): number {
    return rbFFork(
      new URL("./fork-entry.js", import.meta.url).pathname,
      {
        boot: `${TopLevel.Trails!.root()}/config/environment`,
        processClass: rbModName(this.constructor),
        attributes: this._configuredProcess!.attributes,
        name: this.name,
        supervisorId: this.supervisor!.id,
      },
      [(this._bootGuard as unknown as { _writer: PipeIO })._writer],
    );
  }

  /** @internal */
  registerSignalHandlers(this: SupervisedHost): void {
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      onSignal(signal, () => {
        new Thread(() => this.stop());
      });
    }

    onSignal("SIGQUIT", () => {
      exitBang();
    });
  }
}
