import * as I18n from "@blazetrails/i18n";
import { include } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import {
  AASM,
  Base,
  InvalidTransition,
  NoDirectAssignmentError,
  type AASMBlock,
  type AASMClass,
  type AASMOptions,
} from "../../lib/aasm.js";
import "../test-helper.js";

const states: AASMBlock = (aasm) => {
  aasm.state("sleeping", { initial: true });
  aasm.state("running");
  aasm.event("run", (event) => event.transitions({ from: "sleeping", to: "running" }));
};

function define<T extends abstract new (...args: never[]) => object>(
  klass: T,
  options: AASMOptions = {},
  block: AASMBlock = states,
): T & AASMClass {
  include(klass, AASM);
  (klass as T & AASMClass).aasm(options, block);
  return klass as T & AASMClass;
}

describe("a name in an event or transition block", () => {
  it("reads the attributes of the event, and of the transition as they stand then", () => {
    const read: unknown[] = [];
    define(class Job {}, {}, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => {
        read.push(event.name, event.stateMachine.name, event.defaultDisplayName);
        event.transitions({ from: "sleeping", to: "running" }, (transition) => {
          read.push(transition.from, transition.to, transition.failures);
        });
      });
    });
    expect(read.slice(0, 5)).toEqual(["run", "default", "Run", null, null]);
    expect(typeof read[5]).not.toBe("function");
  });
});

describe("noDirectAssignment on a class with its own accessor", () => {
  class Stored {
    private _stage: string | null = "kept";
    get stage(): string | null {
      return this._stage;
    }
    set stage(value: string | null) {
      this._stage = `stored ${value}`;
    }
  }

  it("keeps an inherited reader and calls the inherited writer once allowed", () => {
    const Job = define(class Job extends Stored {}, { column: "stage", noDirectAssignment: true });
    const job = new Job();
    expect(job.stage).toBe("kept");
    expect(() => (job.stage = "running")).toThrow(NoDirectAssignmentError);
    Job.aasm().stateMachine.config.noDirectAssignment = false;
    job.stage = "running";
    expect(job.stage).toBe("stored running");
  });

  it("keeps the reader the class defines itself", () => {
    class Job {
      get stage(): string {
        return "own";
      }
      set stage(_value: string) {}
    }
    const job = new (define(Job, { column: "stage", noDirectAssignment: true }))();
    expect(job.stage).toBe("own");
    expect(() => (job.stage = "running")).toThrow(NoDirectAssignmentError);
  });
});

describe("InvalidTransition", () => {
  it("builds its message with a subclass's reasoning", () => {
    class Refused extends InvalidTransition {
      override reasoning(): string {
        return ` ${this.eventName} on ${this.stateMachineName}: ${rbInspect(this.failures)}`;
      }
    }
    const job = new (define(class Job {}))();
    expect(new Refused(job as AASM, "run", "default", ["busy"]).message).toBe(
      `Event 'run' cannot transition from 'sleeping'. run on default: ["busy"]`,
    );
  });
});

describe("withKlass", () => {
  it("is built with the four arguments the gem passes", () => {
    const counts: number[] = [];
    class Counting extends Base {
      constructor(...args: ConstructorParameters<typeof Base>) {
        super(...args);
        counts.push(args.length);
      }
    }
    define(class Job {}, { withKlass: Counting });
    expect(counts).toEqual([4]);
  });
});

describe("a state's name with I18n loaded", () => {
  it("is translated for a plain class that has a modelName", async () => {
    I18n.backend().storeTranslations("en", {
      activerecord: { attributes: { plain_job: { "aasm_state/running": "On the move" } } },
    });
    try {
      class PlainJob {
        static get modelName(): object {
          return new (class {
            get i18nKey(): string {
              return "plain_job";
            }
          })();
        }
      }
      const [sleeping, running] = define(PlainJob).aasm().states;
      expect(running.displayName).toBe("On the move");
      expect(sleeping.displayName).toBe("Sleeping");
    } finally {
      await I18n.reloadBang();
    }
  });
});
