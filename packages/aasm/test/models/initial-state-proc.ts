/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class InitialStateProc extends Example {
  static RICH = 1_000_000;

  balance: any = null;

  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("retired");
      aasm.state("selling_bad_mortgages");
      aasm.initialState((banker: any) => (banker.isRich() ? "retired" : "selling_bad_mortgages"));
    });
  }

  constructor(balance = 0) {
    super();
    this.balance = balance;
  }
  isRich() {
    return this.balance >= InitialStateProc.RICH;
  }
}

export class InitialStateProcMultiple extends Example {
  static RICH = 1_000_000;

  balance: any = null;

  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("retired");
      aasm.state("selling_bad_mortgages");
      aasm.initialState((banker: any) => (banker.isRich() ? "retired" : "selling_bad_mortgages"));
    });
  }

  constructor(balance = 0) {
    super();
    this.balance = balance;
  }
  isRich() {
    return this.balance >= InitialStateProcMultiple.RICH;
  }
}
