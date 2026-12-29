/* eslint-disable @typescript-eslint/no-explicit-any */
import { Time } from "@blazetrails/date";
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class ComplexExample extends Example {
  static {
    include(this, AASM);
  }

  activationCode: any = null;
  activatedAt: any = null;
  deletedAt: any = null;

  static {
    this.aasm((aasm) => {
      aasm.state("passive");
      aasm.state("pending", { initial: true, beforeEnter: "makeActivationCode" });
      aasm.state("active", { beforeEnter: "doActivate" });
      aasm.state("suspended");
      aasm.state("deleted", { beforeEnter: "doDelete" });
      aasm.state("waiting");

      aasm.event("register", (event) => {
        event.transitions({ from: "passive", to: "pending" }, (transition) => {
          transition.guard((record: any) => record.canRegister());
        });
      });

      aasm.event("activate", (event) => {
        event.transitions({ from: "pending", to: "active" });
      });

      aasm.event("suspend", (event) => {
        event.transitions({ from: ["passive", "pending", "active"], to: "suspended" });
      });

      aasm.event("delete", (event) => {
        event.transitions({ from: ["passive", "pending", "active", "suspended"], to: "deleted" });
      });

      aasm.event("unpassify", (event) => {
        event.transitions({
          from: "passive",
          to: "active",
          guard: (_record: any, _u: any) => false,
        });
      });

      aasm.event("unsuspend", (event) => {
        event.transitions({
          from: "suspended",
          to: "active",
          guard: (record: any) => record.hasActivated(),
        });
        event.transitions({ from: "suspended", to: "pending", guard: "hasActivationCode" });
        event.transitions({ from: "suspended", to: "passive" });
      });

      aasm.event("wait", (event) => {
        event.transitions({ from: "suspended", to: "waiting", guard: "isIfPolite" });
      });
    });
  }

  constructor() {
    super();

    this.aasm().enterInitialState();
  }

  makeActivationCode() {
    this.activationCode = "moo";
  }

  doActivate() {
    this.activatedAt = Time.now();
    this.activationCode = null;
  }

  doDelete() {
    this.deletedAt = Time.now();
  }

  doUndelete() {
    this.deletedAt = false;
  }

  canRegister() {
    return true;
  }

  hasActivated() {
    return !!this.activatedAt;
  }

  hasActivationCode() {
    return !!this.activationCode;
  }

  isIfPolite(phrase: any = null) {
    return phrase === "please";
  }
}

export class ComplexExampleMultiple extends Example {
  static {
    include(this, AASM);
  }

  activationCode: any = null;
  activatedAt: any = null;
  deletedAt: any = null;

  static {
    this.aasm("left", (aasm) => {
      aasm.state("passive");
      aasm.state("pending", { initial: true, beforeEnter: "makeActivationCode" });
      aasm.state("active", { beforeEnter: "doActivate" });
      aasm.state("suspended");
      aasm.state("deleted", { beforeEnter: "doDelete" });
      aasm.state("waiting");

      aasm.event("left_register", (event) => {
        event.transitions({ from: "passive", to: "pending" }, (transition) => {
          transition.guard((record: any) => record.canRegister());
        });
      });

      aasm.event("left_activate", (event) => {
        event.transitions({ from: "pending", to: "active" });
      });

      aasm.event("left_suspend", (event) => {
        event.transitions({ from: ["passive", "pending", "active"], to: "suspended" });
      });

      aasm.event("left_delete", (event) => {
        event.transitions({ from: ["passive", "pending", "active", "suspended"], to: "deleted" });
      });

      aasm.event("left_unpassify", (event) => {
        event.transitions({
          from: "passive",
          to: "active",
          guard: (_record: any, _u: any) => false,
        });
      });

      aasm.event("left_unsuspend", (event) => {
        event.transitions({
          from: "suspended",
          to: "active",
          guard: (record: any) => record.hasActivated(),
        });
        event.transitions({ from: "suspended", to: "pending", guard: "hasActivationCode" });
        event.transitions({ from: "suspended", to: "passive" });
      });

      aasm.event("left_wait", (event) => {
        event.transitions({ from: "suspended", to: "waiting", guard: "isIfPolite" });
      });
    });
  }

  static {
    this.aasm("right", (aasm) => {
      aasm.state("passive");
      aasm.state("pending", { initial: true, beforeEnter: "makeActivationCode" });
      aasm.state("active", { beforeEnter: "doActivate" });
      aasm.state("suspended");
      aasm.state("deleted", { beforeEnter: "doDelete" });
      aasm.state("waiting");

      aasm.event("right_register", (event) => {
        event.transitions({ from: "passive", to: "pending" }, (transition) => {
          transition.guard((record: any) => record.canRegister());
        });
      });

      aasm.event("right_activate", (event) => {
        event.transitions({ from: "pending", to: "active" });
      });

      aasm.event("right_suspend", (event) => {
        event.transitions({ from: ["passive", "pending", "active"], to: "suspended" });
      });

      aasm.event("right_delete", (event) => {
        event.transitions({ from: ["passive", "pending", "active", "suspended"], to: "deleted" });
      });

      aasm.event("right_unpassify", (event) => {
        event.transitions({
          from: "passive",
          to: "active",
          guard: (_record: any, _u: any) => false,
        });
      });

      aasm.event("right_unsuspend", (event) => {
        event.transitions({
          from: "suspended",
          to: "active",
          guard: (record: any) => record.hasActivated(),
        });
        event.transitions({ from: "suspended", to: "pending", guard: "hasActivationCode" });
        event.transitions({ from: "suspended", to: "passive" });
      });

      aasm.event("right_wait", (event) => {
        event.transitions({ from: "suspended", to: "waiting", guard: "isIfPolite" });
      });
    });
  }

  constructor() {
    super();

    this.aasm("left").enterInitialState();
    this.aasm("right").enterInitialState();
  }

  makeActivationCode() {
    this.activationCode = this.activationCode ? this.activationCode + "2" : "1";
  }

  doActivate() {
    this.activatedAt = Time.now();
    this.activationCode = null;
  }

  doDelete() {
    this.deletedAt = Time.now();
  }

  doUndelete() {
    this.deletedAt = false;
  }

  canRegister() {
    return true;
  }

  hasActivated() {
    return !!this.activatedAt;
  }

  hasActivationCode() {
    return !!this.activationCode;
  }

  isIfPolite(phrase: any = null) {
    return phrase === "please";
  }
}
