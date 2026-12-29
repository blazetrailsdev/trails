/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AASM } from "../../../lib/aasm.js";
import { attrAccessor } from "../../support/attr-accessor.js";
import { Record } from "../../support/record.js";

export class Validator extends Record {
  static {
    attrAccessor(
      this,
      "afterAllTransactionsPerformed",
      "afterTransactionPerformedOnFail",
      "afterTransactionPerformedOnFailWithReason",
      "afterTransactionPerformedOnRun",
      "beforeAllTransactionsPerformed",
      "beforeTransactionPerformedOnFail",
      "beforeTransactionPerformedOnFailWithReason",
      "beforeTransactionPerformedOnRun",
      "invalid",
    );

    this.validate((model: any) => {
      if (model.invalid) model.errors.add("validator", "invalid");
    });

    include(this, AASM);

    this.aasm({ column: "status", whinyPersistence: true }, (aasm) => {
      aasm.beforeAllTransactions("beforeAllTransactions");
      aasm.afterAllTransactions("afterAllTransactions");

      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.state("failed", { afterEnter: "failOnPurpose" });

      aasm.event("run", { afterCommit: "changeNameBang" }, (event) => {
        event.afterTransaction((record: any) => {
          record.afterTransactionPerformedOnRun = true;
        });

        event.beforeTransaction((record: any) => {
          record.beforeTransactionPerformedOnRun = true;
        });

        event.transitions({ to: "running", from: "sleeping" });
      });

      aasm.event("sleep", (event) => {
        event.afterCommit((record: any, name: any) => record.changeNameOnSleep(name));
        event.transitions({ to: "sleeping", from: "running" });
      });

      aasm.event("fail", (event) => {
        event.afterTransaction((record: any) => {
          record.afterTransactionPerformedOnFail = true;
        });

        event.beforeTransaction((record: any) => {
          record.beforeTransactionPerformedOnFail = true;
        });

        event.transitions({ to: "failed", from: ["sleeping", "running"] });
      });

      aasm.event("fail_with_reason", (event) => {
        event.afterTransaction((record: any, { reason, ..._rest }: any) => {
          record.afterTransactionPerformedOnFailWithReason = reason;
        });

        event.beforeTransaction((record: any, { reason, ..._rest }: any) => {
          record.beforeTransactionPerformedOnFailWithReason = reason;
        });

        event.transitions({ to: "failed", from: ["sleeping", "running"] });
      });
    });

    this.validatesPresenceOf("name");
  }

  async changeNameBang() {
    this.name = "name changed";
    await this.saveBang();
  }

  async changeNameOnSleep(name: any) {
    this.name = name;
    await this.saveBang();
  }

  failOnPurpose() {
    throw new StandardError("failed on purpose");
  }

  afterAllTransactions() {
    this.afterAllTransactionsPerformed = true;
  }

  beforeAllTransactions() {
    this.beforeAllTransactionsPerformed = true;
  }
}

export class MultipleValidator extends Record {
  static {
    include(this, AASM);
    this.aasm("left", { column: "status", whinyPersistence: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.state("failed", { afterEnter: "failOnPurpose" });

      aasm.event("run", { afterCommit: "changeNameBang" }, (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
      aasm.event("sleep", (event) => {
        event.afterCommit((record: any, name: any) => record.changeNameOnSleep(name));
        event.transitions({ to: "sleeping", from: "running" });
      });
      aasm.event("fail", (event) => {
        event.transitions({ to: "failed", from: ["sleeping", "running"] });
      });
    });

    this.validatesPresenceOf("name");
  }

  async changeNameBang() {
    this.name = "name changed";
    await this.saveBang();
  }

  async changeNameOnSleep(name: any) {
    this.name = name;
    await this.saveBang();
  }

  failOnPurpose() {
    throw new StandardError("failed on purpose");
  }
}
