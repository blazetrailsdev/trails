import { TopLevel, constSet, StandardError } from "@blazetrails/ruby-compat";
import { Base } from "../../lib/base.js";

export class BeforeEnqueueError extends StandardError {}
constSet(TopLevel, "BeforeEnqueueError", BeforeEnqueueError);

export class RetriesJob extends Base {
  static toString(): string {
    return "RetriesJob";
  }

  declare raiseBeforeEnqueue: unknown;

  async perform(): Promise<void> {
    if (this.executions! <= 1) await this.retryJob();
  }
}
constSet(TopLevel, "RetriesJob", RetriesJob);

RetriesJob.beforePerform(function (this: RetriesJob) {
  this.raiseBeforeEnqueue = true;
});

RetriesJob.beforeEnqueue(function (this: RetriesJob) {
  try {
    if (this.raiseBeforeEnqueue != null && this.raiseBeforeEnqueue !== false) {
      throw new BeforeEnqueueError();
    }
  } finally {
    this.raiseBeforeEnqueue = false;
  }
});

RetriesJob.retryOn(BeforeEnqueueError);
