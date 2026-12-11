import type { Config } from "./config.js";
import type { QueueEvent } from "./queue.js";

export class Processor {
  /** @internal */
  readonly config: Config;

  constructor(config: Config) {
    this.config = config;
  }

  /** @internal */
  async _processChanges(event: QueueEvent): Promise<void> {
    const changes = [event];
    while (!this.config.eventQueue.isEmpty()) changes.push((await this.config.eventQueue.pop())!);

    if (!this.config.isCallable()) return;

    const hash = await this.config.optimizeChanges(changes);
    const result: [string[], string[], string[]] = [hash.modified, hash.added, hash.removed];
    if (result.every((a) => a.length === 0)) return;

    await this.config.call(...result);
  }
}
