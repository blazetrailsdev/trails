import { Base } from "@blazetrails/activejob";
import { resolveTsThenJs } from "@blazetrails/ruby-compat/load";

export class RecurringJob extends Base {
  static {
    this.queueAs("solid_queue_recurring");
  }

  /** @inventedArm resolveTsThenJs — PERMANENT */
  async perform(command: string): Promise<void> {
    await ((await import(resolveTsThenJs(command))) as { default: () => unknown }).default();
  }
}
