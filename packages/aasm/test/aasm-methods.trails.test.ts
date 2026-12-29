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

function isAlwaysTrue(note: Note): boolean {
  // @ts-expect-error a promise is always truthy
  return note.maySignOff() ? true : false;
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

  it("rejects a guard question that is not awaited", () => {
    expect(isAlwaysTrue(new Note())).toBe(true);
  });
});
