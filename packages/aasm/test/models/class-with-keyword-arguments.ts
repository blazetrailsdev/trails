import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class CallbackWithOptionalKeywordArguments {
  private _stateMachine: Example;
  private _myOptionalArg: unknown;

  constructor(
    stateMachine: Example,
    { myOptionalArg = null, ..._args }: { myOptionalArg?: unknown; [key: string]: unknown } = {},
  ) {
    this._stateMachine = stateMachine;
    this._myOptionalArg = myOptionalArg;
  }

  call(): void {
    if (this._myOptionalArg) this._stateMachine.myAttribute = this._myOptionalArg;
  }
}

export class CallbackWithRequiredKeywordArguments {
  private _stateMachine: Example;
  private _myRequiredArg: unknown;

  constructor(stateMachine: Example, { myRequiredArg }: { myRequiredArg: unknown }) {
    this._stateMachine = stateMachine;
    this._myRequiredArg = myRequiredArg;
  }

  call(): void {
    this._stateMachine.myAttribute = this._myRequiredArg;
  }
}

export class ClassWithKeywordArguments extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("open", { initial: true, column: "status" });
      aasm.state("closed");

      aasm.event("close_forever", (event) => {
        event.before("_beforeClose");
        event.transitions({ from: "open", to: "closed" });
      });

      aasm.event("close_temporarily", (event) => {
        event.before("_beforeClose");
        event.transitions({
          from: "open",
          to: "closed",
          after: [CallbackWithOptionalKeywordArguments],
        });
      });

      aasm.event("close_then_something_else", (event) => {
        event.before("_beforeClose");
        event.transitions({
          from: "open",
          to: "closed",
          after: [CallbackWithRequiredKeywordArguments, CallbackWithRequiredKeywordArguments],
        });
      });
    });
  }

  _beforeClose(): void {
    this.myAttribute = "closed_forever";
  }
}
