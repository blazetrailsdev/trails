import { Job } from "./job.js";

export class NightJob extends Job {
  static {
    this.aasm("review", (aasm) => {
      aasm.state("rejected");
      aasm.event("reject", (event) => {
        event.transitions({ from: "unapproved", to: "rejected" });
      });
    });
  }
}
