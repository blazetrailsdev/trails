import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class Transactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: "startWorker", afterEnter: "fail" });

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }

  async startWorker() {
    const worker = await this.worker;
    await worker.updateAttribute("status", "running");
  }

  fail() {
    throw new StandardError("failed on purpose");
  }
}

export class NoLockTransactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }
}

export class LockTransactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm({ column: "status", requiresLock: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }
}

export class LockNoWaitTransactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm({ column: "status", requiresLock: "FOR UPDATE NOWAIT" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }
}

export class NoTransactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm({ column: "status", useTransactions: false }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: "startWorker", afterEnter: "fail" });

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }

  async startWorker() {
    const worker = await this.worker;
    await worker.updateAttribute("status", "running");
  }

  fail() {
    throw new StandardError("failed on purpose");
  }
}

export class MultipleTransactor extends Record {
  static {
    this.belongsTo("worker");
  }

  static {
    include(this, AASM);

    this.aasm("left", { column: "status" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: "startWorker", afterEnter: "fail" });

      aasm.event("run", (event) => {
        event.transitions({ to: "running", from: "sleeping" });
      });
    });
  }

  async startWorker() {
    const worker = await this.worker;
    await worker.updateAttribute("status", "running");
  }

  fail() {
    throw new StandardError("failed on purpose");
  }
}
