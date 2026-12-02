import { constSet } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { type Relation } from "@blazetrails/activerecord";
import { include, isPresent, type HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { Record } from "./record.js";
import { SolidQueue } from "./solid-queue.js";
import { Executor } from "./process/executor.js";
import { Prunable, type ClassMethods as PrunableClassMethods } from "./process/prunable.js";

export class Process extends Record {
  declare kind: string;
  declare name: string;
  declare pid: number;
  declare hostname: string | null;
  declare metadata: HashWithIndifferentAccess;
  declare last_heartbeat_at: Time;
  declare supervisor_id: unknown;
  declare supervisor: Promise<Process | null>;
  declare supervisees: Relation<Process>;
  declare failAllClaimedExecutionsWith: (error: Error) => Promise<unknown>;
  declare releaseAllClaimedExecutions: typeof Executor.prototype.releaseAllClaimedExecutions;
  declare prune: typeof Prunable.prototype.prune;
  declare static prunable: () => Relation<Process>;
  declare static prune: typeof PrunableClassMethods.prune;

  static {
    constSet(SolidQueue, "Process", this);

    include(this, Executor);
    include(this, Prunable);

    this.belongsTo("supervisor", {
      className: "Process",
      optional: true,
      inverseOf: "supervisees",
    });
    this.hasMany("supervisees", {
      className: "Process",
      inverseOf: "supervisor",
      foreignKey: "supervisor_id",
    });

    this.store("metadata", { coder: JSON });
  }

  static async register(attributes: { [key: string]: unknown }): Promise<Process> {
    return await SolidQueue.instrument("register_process", attributes, async (payload) => {
      try {
        const process = await this.createBang({
          ...attributes,
          last_heartbeat_at: Time.current(),
        });
        payload.process_id = process.id;
        return process;
      } catch (error) {
        payload.error = error;
        throw error;
      }
    });
  }

  async heartbeat(): Promise<void> {
    try {
      this.restoreAttributes();
      await this.withLock(async () => {
        await this.touch("last_heartbeat_at");
      });
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
      this.restoreAttributes();
      throw error;
    }
  }

  async deregister({ pruned = false }: { pruned?: boolean } = {}): Promise<void> {
    await SolidQueue.instrument(
      "deregister_process",
      { process: this, pruned: pruned },
      async (payload) => {
        try {
          await this.destroyBang();

          if (!(this.isSupervised() || pruned)) {
            for (const supervisee of await this.supervisees.toArray()) {
              await supervisee.deregister();
            }
          }
        } catch (error) {
          payload.error = error;
          throw error;
        }
      },
    );
  }

  /** @internal */
  private isSupervised(): boolean {
    return isPresent(this.supervisor_id);
  }
}
SolidQueue.Process = Process;
