import { Duration } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { Job } from "./job.js";
import { Pause } from "./pause.js";
import { ReadyExecution } from "./ready-execution.js";

export class Queue {
  name: string;
  declare private _size: number | undefined;
  declare private _latency: number | undefined;

  static async all(): Promise<Queue[]> {
    return (await Job.distinctValuesOf("queue_name")).map((name) => new this(name as string));
  }

  static findByName(name: string): Queue {
    return new this(name);
  }

  constructor(name: string) {
    this.name = name;
  }

  async isPaused(): Promise<boolean> {
    return await Pause.isExists({ queue_name: this.name });
  }

  async pause(): Promise<unknown> {
    return await Pause.createOrFindByBang({ queue_name: this.name });
  }

  async resume(): Promise<number> {
    return await Pause.where({ queue_name: this.name }).deleteAll();
  }

  async clear(): Promise<void> {
    await (
      ReadyExecution.queuedAs(this.name) as unknown as typeof ReadyExecution
    ).discardAllInBatches();
  }

  async size(): Promise<number> {
    return (this._size ??= await ReadyExecution.queuedAs(this.name).count());
  }

  async latency(): Promise<number> {
    if (this._latency === undefined) {
      const now = Time.current();
      const oldestEnqueuedAt =
        ((await ReadyExecution.queuedAs(this.name).minimum("created_at")) as Time | null) ?? now;

      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- `Math.trunc` answers `-0` for a fraction below zero, where `to_i` answers `0`.
      this._latency = toI(now.minus(oldestEnqueuedAt)) as number;
    }
    return this._latency;
  }

  async humanLatency(): Promise<string> {
    return Duration.build(await this.latency()).inspect();
  }

  equals(queue: Queue): boolean {
    return this.name === queue.name;
  }

  eql(queue: Queue): boolean {
    return this.equals(queue);
  }

  hash(): number {
    return rbHash(this.name);
  }
}
