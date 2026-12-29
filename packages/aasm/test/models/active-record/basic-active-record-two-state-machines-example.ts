import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class BasicActiveRecordTwoStateMachinesExample extends Record {
  static {
    include(this, AASM);

    this.aasm("search", (aasm) => {
      aasm.state("initialised", { initial: true });
      aasm.state("queried");
      aasm.state("requested");

      aasm.event("query", (event) => {
        event.transitions({ from: ["initialised", "requested"], to: "queried" });
      });
      aasm.event("request", (event) => {
        event.transitions({ from: "queried", to: "requested" });
      });
    });
  }

  static {
    this.aasm("sync", (aasm) => {
      aasm.state("unsynced", { initial: true });
      aasm.state("synced");

      aasm.event("synchronise", (event) => {
        event.transitions({ from: "unsynced", to: "synced" });
      });
    });
  }
}
