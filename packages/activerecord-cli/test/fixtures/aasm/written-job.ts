import { AASM, type AASMMethods } from "@blazetrails/aasm";
import { Base } from "@blazetrails/activerecord";
import { include } from "@blazetrails/activesupport";

export interface WrittenJob
  extends
    AASMMethods<{
      state: "sleeping" | "running" | "cleaned_up" | "new";
      event: "run" | "clean_up";
    }>,
    AASMMethods<{ namespace: "review"; state: "unapproved" | "approved"; event: "approve" }> {}
export class WrittenJob extends Base {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("sleeping", "running", "cleaned_up", "new");
      aasm.event("run");
    });
  }
}
