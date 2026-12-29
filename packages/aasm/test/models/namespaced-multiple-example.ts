import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class NamespacedMultipleExample extends Example {
  static {
    include(this, AASM);

    this.aasm("status", (aasm) => {
      aasm.state("unapproved", { initial: true });
      aasm.state("approved");

      aasm.event("approve", (event) => {
        event.transitions({ from: "unapproved", to: "approved" });
      });

      aasm.event("unapprove", (event) => {
        event.transitions({ from: "approved", to: "unapproved" });
      });
    });
  }

  static {
    this.aasm("review_status", { namespace: "review" }, (aasm) => {
      aasm.state("unapproved", { initial: true });
      aasm.state("approved");

      aasm.event("approve", (event) => {
        event.transitions({ from: "unapproved", to: "approved" });
      });

      aasm.event("unapprove", (event) => {
        event.transitions({ from: "approved", to: "unapproved" });
      });
    });
  }

  static {
    this.aasm("car", { namespace: "car" }, (aasm) => {
      aasm.state("unsold", { initial: true });
      aasm.state("sold");

      aasm.event("sell", (event) => {
        event.transitions({ from: "unsold", to: "sold" });
      });

      aasm.event("return", (event) => {
        event.transitions({ from: "sold", to: "unsold" });
      });
    });
  }
}
