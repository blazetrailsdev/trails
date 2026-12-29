import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class InvalidPersistor extends Record {
  static {
    include(this, AASM);

    this.aasm({ column: "status", skipValidationOnSave: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
      aasm.event("sleep", (event) => {
        event.transitions({ to: "sleeping", from: "running" });
      });
    });
  }
  static {
    this.validatesPresenceOf("name");
  }
}

export class MultipleInvalidPersistor extends Record {
  static {
    include(this, AASM);

    this.aasm("left", { column: "status", skipValidationOnSave: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
      aasm.event("sleep", (event) => {
        event.transitions({ to: "sleeping", from: "running" });
      });
    });
  }
  static {
    this.validatesPresenceOf("name");
  }
}
