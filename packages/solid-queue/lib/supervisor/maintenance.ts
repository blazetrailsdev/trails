import { Thread } from "@blazetrails/ruby-compat/thread";
import { Concern, extend } from "@blazetrails/activesupport";
import { TimerTask } from "@blazetrails/ruby-compat/concurrent/timer-task";
import { classModule } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { ClaimedExecution } from "../claimed-execution.js";
import { Process } from "../process.js";
import { ProcessMissingError } from "../processes/process-missing-error.js";
import { SolidQueue } from "../solid-queue.js";
import type { ClassMethods as CallbacksClassMethods } from "../processes/callbacks.js";

interface MaintenanceHost {
  _maintenanceTask?: TimerTask;
  process: Process | null;
  wrapInAppExecutor<T>(block: () => T): T;
  handleThreadError(error: unknown): void | Promise<void>;
  pruneDeadProcesses(): Promise<void>;
  releaseClaimedJobsBy(
    terminatedProcess: { name: string },
    options: { withError: Error },
  ): Promise<void>;
}

export class Maintenance {
  static readonly [classModule] = true;

  /**
   * @internal
   * @missingRailsName processAliveThreshold — PERMANENT
   */
  launchMaintenanceTask(this: MaintenanceHost): void {
    this._maintenanceTask = new TimerTask(
      { runNow: true, executionInterval: SolidQueue.processAliveThreshold.toF() },
      () => this.pruneDeadProcesses(),
    );

    this._maintenanceTask.addObserver((_, __, error) => {
      if (error != null) {
        const handled = this.handleThreadError(error);
        if (handled instanceof Promise) new Thread(() => handled);
      }
    });

    this._maintenanceTask.execute();
  }

  /** @internal */
  stopMaintenanceTask(this: MaintenanceHost): void {
    this._maintenanceTask?.shutdown();
  }

  /** @internal */
  async pruneDeadProcesses(this: MaintenanceHost): Promise<void> {
    await this.wrapInAppExecutor(() => Process.prune({ excluding: this.process }));
  }

  /** @internal */
  async failOrphanedExecutions(this: MaintenanceHost): Promise<void> {
    await this.wrapInAppExecutor(() =>
      (ClaimedExecution.orphaned() as unknown as typeof ClaimedExecution).failAllWith(
        new ProcessMissingError(),
      ),
    );
  }

  /** @internal */
  async releaseClaimedJobsBy(
    this: MaintenanceHost,
    terminatedProcess: { name: string },
    { withError }: { withError: Error },
  ): Promise<void> {
    await this.wrapInAppExecutor(async () => {
      const registeredProcess = await Process.findBy({ name: terminatedProcess.name });
      if (registeredProcess) {
        await registeredProcess.failAllClaimedExecutionsWith(withError);
      }
    });
  }

  /** @internal */
  async attemptToReleaseClaimedJobsBy(
    this: MaintenanceHost,
    terminatedProcess: { name: string },
    { withError }: { withError: Error },
  ): Promise<void> {
    try {
      await this.releaseClaimedJobsBy(terminatedProcess, { withError: withError });
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
      await this.handleThreadError(error);
    }
  }
}
extend(Maintenance, Concern);
(
  Maintenance as unknown as {
    included(base: null, block: (this: CallbacksClassMethods) => void): void;
  }
).included(null, function () {
  this.afterBoot(":failOrphanedExecutions");
});
