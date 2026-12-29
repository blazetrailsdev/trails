/* eslint-disable @typescript-eslint/no-explicit-any */
import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class Conversation extends Example {
  static {
    include(this, AASM);

    this.aasm((aasm) => {
      aasm.state("needs_attention", { initial: true });
      aasm.state("read");
      aasm.state("closed");
      aasm.state("awaiting_response");
      aasm.state("junk");

      aasm.event("new_message", () => {});

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });

      aasm.event("reply", () => {});

      aasm.event("close", (event) => {
        event.transitions({ to: "closed", from: ["read", "awaiting_response"] });
      });

      aasm.event("junk", (event) => {
        event.transitions({ to: "junk", from: ["read"] });
      });

      aasm.event("unjunk", () => {});
    });
  }

  constructor(persister: any) {
    super();
    this._persister = persister;
  }

  aasmReadState() {
    return this._persister.readState();
  }

  aasmWriteState(state: any) {
    return this._persister.writeState(state);
  }
}

export class ConversationMultiple extends Example {
  static {
    include(this, AASM);

    this.aasm("left", (aasm) => {
      aasm.state("needs_attention", { initial: true });
      aasm.state("read");
      aasm.state("closed");
      aasm.state("awaiting_response");
      aasm.state("junk");

      aasm.event("new_message", () => {});

      aasm.event("view", (event) => {
        event.transitions({ to: "read", from: ["needs_attention"] });
      });

      aasm.event("reply", () => {});

      aasm.event("close", (event) => {
        event.transitions({ to: "closed", from: ["read", "awaiting_response"] });
      });

      aasm.event("junk", (event) => {
        event.transitions({ to: "junk", from: ["read"] });
      });

      aasm.event("unjunk", () => {});
    });
  }

  constructor(persister: any) {
    super();
    this._persister = persister;
  }

  aasmReadState() {
    return this._persister.readState();
  }

  aasmWriteState(state: any) {
    return this._persister.writeState(state);
  }
}
