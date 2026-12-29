import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, expectTypeOf, it } from "vitest";
import { AASM, type AASMClass, type AASMClassMethods, type AASMMethods } from "../lib/aasm.js";
import { Record } from "./support/record.js";
import "./test-helper.js";

type Shape = { namespace: "review"; state: "in_progress" | "done"; event: "sign_off" };
type Plain = { state: "in_progress" | "done"; event: "sign_off" };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Document extends AASMMethods<Shape> {}
class Document {
  declare static aasm: AASMClass["aasm"];

  static {
    include(this, AASM);
    this.aasm({ namespace: "review" }, (aasm) => {
      aasm.state("in_progress", { initial: true });
      aasm.state("done");
      aasm.event("sign_off", (event) => event.transitions({ from: "in_progress", to: "done" }));
    });
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Note extends AASMMethods<Plain> {}
class Note {
  declare static aasm: AASMClass["aasm"];

  static {
    include(this, AASM);
    this.aasm((aasm) => {
      aasm.state("in_progress", { initial: true });
      aasm.state("done");
      aasm.event("sign_off", (event) => event.transitions({ from: "in_progress", to: "done" }));
    });
  }
}

class PlainRecord extends Record {
  static {
    this.abstractClass = true;
    include(this, AASM);
  }
}
class Review extends PlainRecord {
  static {
    this.aasm({ namespace: "review" }, (aasm) => aasm.state("in_progress", "done"));
  }
}

describe("AASMMethods", () => {
  class Bare {
    static {
      include(this, AASM);
    }
  }
  const own = new Set(Object.getOwnPropertyNames(Bare.prototype));
  const defined = (klass: { prototype: object }): string[] => [
    ...Object.getOwnPropertyNames(klass.prototype).filter((name) => !own.has(name)),
    "aasm",
    "aasmReadState",
    "aasmWriteState",
    "aasmWriteStateWithoutPersistence",
  ];

  it("names every instance method the machine defines", () => {
    const names: { [K in keyof AASMMethods<Plain>]: true } = {
      aasm: true,
      aasmReadState: true,
      aasmWriteState: true,
      aasmWriteStateWithoutPersistence: true,
      isInProgress: true,
      isDone: true,
      signOff: true,
      signOffBang: true,
      signOffWithoutValidationBang: true,
      maySignOff: true,
    };
    expect(Object.keys(names).sort()).toEqual(defined(Note).sort());
  });

  it("names every instance method of a machine with a namespace", () => {
    const names: { [K in keyof AASMMethods<Shape>]: true } = {
      aasm: true,
      aasmReadState: true,
      aasmWriteState: true,
      aasmWriteStateWithoutPersistence: true,
      isReviewInProgress: true,
      isReviewDone: true,
      signOffReview: true,
      signOffReviewBang: true,
      signOffReviewWithoutValidationBang: true,
      maySignOffReview: true,
    };
    expect(Object.keys(names).sort()).toEqual(defined(Document).sort());
  });

  it("names every scope and constant the machine defines", () => {
    const names: { [K in Exclude<keyof AASMClassMethods<Shape>, "aasm">]: true } = {
      STATE_REVIEW_IN_PROGRESS: true,
      STATE_REVIEW_DONE: true,
      inProgress: true,
      done: true,
      reviewInProgress: true,
      reviewDone: true,
    };
    const statics = Object.getOwnPropertyNames(Review).filter((name) =>
      /^STATE_|progress|done/i.test(name),
    );
    expect(Object.keys(names).sort()).toEqual(statics.sort());
  });

  it("types the generated methods", async () => {
    const note = new Note();
    expectTypeOf(note.isDone()).toEqualTypeOf<boolean>();
    expectTypeOf(note.signOff).returns.resolves.toEqualTypeOf<boolean>();
    expectTypeOf<AASMClassMethods<Shape>["STATE_REVIEW_DONE"]>().toEqualTypeOf<"done">();
    expect(await note.maySignOff()).toBe(true);
    expect(await note.signOff()).toBe(true);
    expect(note.isDone()).toBe(true);
  });

  it("answers a guard question with a promise", () => {
    expect(new Note().maySignOff()).toBeInstanceOf(Promise);
  });
});

describe("a callback's record", () => {
  class Job {
    declare static aasm: AASMClass["aasm"];
    declare aasm: AASM["aasm"];
    log: string[] = [];

    note(entry: string): boolean {
      this.log.push(entry);
      return true;
    }

    static {
      include(this, AASM);
      this.aasm((aasm) => {
        aasm.initialState((job) => (job.note("initial") ? "sleeping" : "running"));
        aasm.state("sleeping", { exit: (job) => job.note("exit") });
        aasm.state("running", { enter: [(job) => job.note("enter")] });
        aasm.beforeAllEvents((job) => job.note("before all"));
        aasm.event("run", { guard: (job) => job.note("event guard") }, (event) => {
          event.before((job, by: string) => job.note(`before by ${by}`));
          event.transitions({ from: "sleeping", to: "running", guard: (job) => job.note("guard") });
        });
        aasm.event("rest", (event) => {
          event.transitions({ from: "running", to: "sleeping" }, (transition) => {
            transition.after((job) => job.note("after"));
          });
        });
      });
    }
  }

  class NightJob extends Job {
    readonly shift = "night";

    static {
      this.aasm((aasm) => {
        aasm.event("stop", (event) => {
          event.before((job) => job.note(job.shift));
          // @ts-expect-error -- NightJob has no such method
          event.after((job) => job.missing?.());
          event.transitions({ from: "sleeping", to: "running" });
        });
      });
    }
  }

  it("has the type of the class aasm is called on", async () => {
    const job = new Job();
    expect(await job.aasm().fire("run", "Ada")).toBe(true);
    expect(await job.aasm().fire("rest")).toBe(true);
    expect(job.log).toEqual([
      "initial",
      "before all",
      "before by Ada",
      "event guard",
      "guard",
      "exit",
      "enter",
      "before all",
      "after",
    ]);
  });

  it("is the subclass in a subclass's block", async () => {
    const job = new NightJob();
    await job.aasm().fire("stop");
    expect(job.log).toContain("night");
  });
});
