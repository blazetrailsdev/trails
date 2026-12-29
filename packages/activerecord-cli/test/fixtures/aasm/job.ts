import { AASM } from "@blazetrails/aasm";
import { Base } from "@blazetrails/activerecord";
import { include } from "@blazetrails/activesupport";

const EXTRA = "paused" as string;

export class Job extends Base {
  static {
    include(this, AASM);

    this.aasm({ timestamps: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", "cleaned_up");
      aasm.state("new");
      aasm.state(EXTRA);

      aasm.event("run", { afterCommit: "notifySomebody" }, (event) => {
        event.before((job) => job.log("Preparing to run"));
        event.transitions({ from: "sleeping", to: "running", guard: "hasCapacity" });
      });
      aasm.event("clean_up", (event) => {
        event.transitions({ from: "running", to: "cleaned_up" });
      });
    });

    this.aasm("review", { namespace: true, column: "review_state" }, (aasm) => {
      aasm.state("unapproved", { initial: true });
      aasm.state("approved");
      aasm.event("approve", (event) => {
        event.transitions({ from: "unapproved", to: "approved" });
      });
    });
  }

  log(_message: string): void {}
}
