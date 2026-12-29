import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { AASM, type AASMClass, type Callback } from "../../lib/aasm.js";
import "../test-helper.js";

function jobClass(callback: Callback) {
  return class Job {
    declare static aasm: AASMClass["aasm"];
    declare go: (...args: unknown[]) => Promise<boolean>;
    seen: unknown[] = [];

    static {
      include(this, AASM);
      this.aasm((aasm) => {
        aasm.state("sleeping", { initial: true });
        aasm.state("running");
        aasm.event("go", { before: callback }, (event) => {
          event.transitions({ from: "sleeping", to: "running" });
        });
      });
    }

    literal(a: unknown = null, { b = 9 }: { b?: number } = {}): void {
      this.seen.push(a, b);
    }
  };
}

interface Seen {
  seen: unknown[];
}

class Announce {
  constructor(
    private readonly job: Seen,
    private readonly a: unknown = null,
    private readonly keywords: { b?: number } = {},
  ) {}

  call(): void {
    this.job.seen.push(this.a, this.keywords.b);
  }
}

class AnnounceKeywords {
  private readonly pair: unknown[];

  constructor(
    private readonly job: Seen,
    a: unknown = null,
    { b = 9 }: { b?: number } = {},
  ) {
    this.pair = [a, b];
  }

  call(): void {
    this.job.seen.push(...this.pair);
  }
}

describe("a keyword after an absent positional", () => {
  const proc = (job: object, a: unknown = null, { b = 9 }: { b?: number } = {}) => {
    (job as Seen).seen.push(a, b);
  };

  it.each<[string, Callback]>([
    ["a proc", proc],
    ["a method name", "literal"],
    ["a class", AnnounceKeywords],
  ])("reaches the keyword of %s", async (_, callback) => {
    const job = new (jobClass(callback))();
    await job.go({ b: 1 });
    expect(job.seen).toEqual([null, 1]);

    const given = new (jobClass(callback))();
    await given.go("x", { b: 1 });
    expect(given.seen).toEqual(["x", 1]);
  });

  it("leaves a hash positional alone when there is no keyword", async () => {
    const job = new (jobClass(Announce))();
    await job.go("x", { b: 1 });
    expect(job.seen).toEqual(["x", 1]);
  });
});
