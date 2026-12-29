import { describe, it, type TestContext } from "vitest";
import { seconds, TaggedLogging, Logger, with as with_ } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import {
  assertEqual,
  assertMatch,
  assertNoMatch,
  assertNothingRaised,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { freezeTime } from "@blazetrails/activesupport/testing/time-helpers";
import { Time } from "@blazetrails/date";
import { constSet, include, sortBy, StandardError, StringIO } from "@blazetrails/ruby-compat";
import { Base } from "../lib/base.js";
import { Continuable } from "../lib/continuable.js";
import { Continuation } from "../lib/continuation.js";
import type { Step } from "../lib/continuation/step.js";
import { TestHelper } from "../lib/continuation/test-helper.js";
import { LogSubscriber } from "../lib/log-subscriber.js";
import { ActiveJob } from "../lib/namespaces.js";
import type { TestAdapter } from "../lib/queue-adapters/test-adapter.js";
import { isAdapterIs } from "./helper.js";
import { JobBuffer } from "./support/job-buffer.js";

class TestLogger extends Logger {
  private _file: StringIO;

  constructor() {
    const file = new StringIO();
    super(file);
    this._file = file;
  }

  get messages(): string {
    this._file.rewind();
    return this._file.read();
  }
}

type TaggedTestLogger = TestLogger & { level: number };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface TestContinuation extends Omit<TestHelper, "beforeSetup" | "afterTeardown"> {}

class TestContinuation extends TestCase {
  declare logger: TaggedTestLogger;
  oldLogger: typeof Base.logger = null;
  performEnqueuedJobsWas: unknown;
  performEnqueuedAtJobsWas: unknown;

  override setup(): void {
    JobBuffer.clear();
    this.oldLogger = Base.logger;
    this.logger = TaggedLogging.new(new TestLogger());
    this.setLogger(this.logger);
    LogSubscriber.attachTo("active_job");

    const adapter = this.queueAdapter() as TestAdapter;
    this.performEnqueuedJobsWas = adapter.performEnqueuedJobs;
    this.performEnqueuedAtJobsWas = adapter.performEnqueuedAtJobs;
    adapter.performEnqueuedJobs = adapter.performEnqueuedAtJobs = false;
  }

  override teardown(): void {
    const adapter = this.queueAdapter() as TestAdapter;
    adapter.performEnqueuedJobs = this.performEnqueuedJobsWas;
    adapter.performEnqueuedAtJobs = this.performEnqueuedAtJobsWas;

    LogSubscriber.logSubscribers().pop();
    this.setLogger(this.oldLogger);
  }

  setLogger(logger: typeof Base.logger): void {
    Base.logger = logger;
  }
}
include(TestContinuation, TestHelper);
constSet(ActiveJob, "TestContinuation", TestContinuation);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ContinuableJob extends Pick<Continuable, "step" | "continuation"> {}

class ContinuableJob extends Base {
  declare static maxResumptions: number | null;
  declare static resumeOptions: Record<string, unknown>;
  declare static resumeErrorsAfterAdvancing: boolean;

  static {
    include(this, Continuable);
  }
}
constSet(TestContinuation, "ContinuableJob", ContinuableJob);

class IteratingRecord {
  static records: IteratingRecord[] = [];

  constructor(
    public id: number,
    public name: string,
  ) {}

  static async findEach(
    { start = null }: { start?: unknown },
    block: (record: IteratingRecord) => unknown,
  ): Promise<void> {
    for (const record of sortBy(this.records, (r) => r.id)) {
      if (start != null && record.id < (start as number)) continue;

      await block(record);
    }
  }
}

function iteratingRecords(): IteratingRecord[] {
  return [123, 432, 6565, 3243, 234, 13, 22].map((i) => new IteratingRecord(i, `item_${i}`));
}

class IteratingJob extends ContinuableJob {
  async perform({
    raiseWhenCursor = null,
  }: { raiseWhenCursor?: number | null } = {}): Promise<void> {
    await this.step(":rename", async (step) => {
      await IteratingRecord.findEach({ start: step.cursor }, async (record) => {
        if (raiseWhenCursor != null && step.cursor === raiseWhenCursor) {
          throw new StandardError("Cursor error");
        }
        record.name = `new_${record.name}`;
        await step.advanceBang({ from: record.id });
      });
    });
  }
}
constSet(TestContinuation, "IteratingJob", IteratingJob);

class LinearJob extends ContinuableJob {
  static items: string[];

  async perform(): Promise<void> {
    await this.step(":step_one");
    await this.step(":step_two");
    await this.step(":step_three");
    await this.step(":step_four");
  }

  private ["step_one"](): void {
    LinearJob.items.push("item1");
  }

  private ["step_two"](): void {
    LinearJob.items.push("item2");
  }

  private ["step_three"](): void {
    LinearJob.items.push("item3");
  }

  private ["step_four"](): void {
    LinearJob.items.push("item4");
  }
}
constSet(TestContinuation, "LinearJob", LinearJob);

class DeletingJob extends ContinuableJob {
  static items: string[];

  async perform(): Promise<void> {
    await this.step(":delete", async (step) => {
      for (;;) {
        if (DeletingJob.items.length === 0) break;
        DeletingJob.items.shift();
        await step.checkpointBang();
      }
    });
  }
}
constSet(TestContinuation, "DeletingJob", DeletingJob);

class DuplicateStepJob extends ContinuableJob {
  async perform(): Promise<void> {
    await this.step(":duplicate", (_step) => {});
    await this.step(":duplicate", (_step) => {});
  }
}
constSet(TestContinuation, "DuplicateStepJob", DuplicateStepJob);

class NestedStepsJob extends ContinuableJob {
  async perform(): Promise<void> {
    await this.step(":outer_step", async () => {
      await this.step(":inner_step", () => {});
    });
  }
}
constSet(TestContinuation, "NestedStepsJob", NestedStepsJob);

class StringStepNameJob extends ContinuableJob {
  async perform(): Promise<void> {
    await this.step("string_step_name", () => {});
  }
}
constSet(TestContinuation, "StringStepNameJob", StringStepNameJob);

class ResumeWrongStepJob extends ContinuableJob {
  async perform(): Promise<void> {
    if (this.continuation.isStarted()) {
      await this.step(":unexpected", (_step) => {});
    } else {
      await this.step(":iterating", { start: 0 }, async (step) => {
        for (let i = (step.cursor as number | null) ?? 1; i <= 4; i++) {
          await step.advanceBang();
        }
      });
    }
  }
}
constSet(TestContinuation, "ResumeWrongStepJob", ResumeWrongStepJob);

class ChangedStepOrderJob extends ContinuableJob {
  async perform(): Promise<void> {
    if (this.continuation.isStarted()) {
      await this.step(":step_one", () => {});
      await this.step(":step_two", () => {});
      await this.step(":step_two_and_a_half", () => {});
      await this.step(":step_three", () => {});
      await this.step(":step_four", () => {});
    } else {
      await this.step(":step_one", () => {});
      await this.step(":step_two", () => {});
      await this.step(":step_three", () => {});
      await this.step(":step_four", () => {});
    }
  }
}
constSet(TestContinuation, "ChangedStepOrderJob", ChangedStepOrderJob);

class AdvancingJob extends ContinuableJob {
  async perform(startFrom: unknown, advanceFrom: unknown = null): Promise<void> {
    await this.step(":test_step", { start: startFrom }, async (step) => {
      await step.advanceBang({ from: advanceFrom });
    });
  }
}
constSet(TestContinuation, "AdvancingJob", AdvancingJob);

class NestedCursorJob extends ContinuableJob {
  static items: string[][];

  async perform(): Promise<void> {
    const items = NestedCursorJob.items;
    const cursor = (step: Step) => step.cursor as [number, number];
    await this.step(":updating_sub_items", { start: [0, 0] }, async (step) => {
      for (const innerItems of items.slice(cursor(step)[0])) {
        for (const item of innerItems.slice(cursor(step)[1])) {
          items[cursor(step)[0]][cursor(step)[1]] = `new_${item}`;

          await step.setBang([cursor(step)[0], cursor(step)[1] + 1]);
        }

        await step.setBang([cursor(step)[0] + 1, 0]);
      }
    });
  }
}
constSet(TestContinuation, "NestedCursorJob", NestedCursorJob);

class ArrayCursorJob extends ContinuableJob {
  static items: unknown[] = [];

  async perform(objects: unknown[]): Promise<void> {
    await this.step(":iterate_objects", { start: 0 }, async (step) => {
      for (const object of objects.slice(step.cursor as number)) {
        ArrayCursorJob.items.push(object);
        await step.advanceBang();
      }
    });
  }
}
constSet(TestContinuation, "ArrayCursorJob", ArrayCursorJob);

class LimitedResumesJob extends ContinuableJob {
  static {
    this.maxResumptions = 2;
  }

  async perform(iterations: number): Promise<void> {
    await this.step(":iterate", { start: 0 }, async (step) => {
      for (let i = step.cursor as number; i <= iterations; i++) {
        await step.advanceBang();
      }
    });
  }
}
constSet(TestContinuation, "LimitedResumesJob", LimitedResumesJob);

class IsolatedStepsJob extends ContinuableJob {
  static items: string[] = [];

  async perform(...isolated: string[]): Promise<void> {
    await this.step(":step_one", { isolated: isolated.includes(":step_one") }, (_step) => {
      IsolatedStepsJob.items.push("step_one");
    });
    await this.step(":step_two", { isolated: isolated.includes(":step_two") }, (_step) => {
      IsolatedStepsJob.items.push("step_two");
    });
    await this.step(":step_three", { isolated: isolated.includes(":step_three") }, (_step) => {
      IsolatedStepsJob.items.push("step_three");
    });
    await this.step(":step_four", { isolated: isolated.includes(":step_four") }, (_step) => {
      IsolatedStepsJob.items.push("step_four");
    });
  }
}
constSet(TestContinuation, "IsolatedStepsJob", IsolatedStepsJob);

type Ctx = TestContext & { testCase: TestContinuation };

const times = <T>(n: number, block: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => block(i));
const adapterOf = (t: TestContinuation) => t.queueAdapter() as TestAdapter;

describe.skipIf(!isAdapterIs("test"))("ActiveJob::TestContinuation", () => {
  it("iterates", async ({ testCase: t }: Ctx) => {
    IteratingRecord.records = iteratingRecords();

    await IteratingJob.performLater();

    await t.assertEnqueuedJobs(0, { only: IteratingJob }, () => t.performEnqueuedJobs());

    assertEqual(
      "new_item_123 new_item_432 new_item_6565 new_item_3243 new_item_234 new_item_13 new_item_22".split(
        " ",
      ),
      IteratingRecord.records.map((r) => r.name),
    );
  });

  it("iterates and continues", async ({ testCase: t }: Ctx) => {
    IteratingRecord.records = iteratingRecords();

    await IteratingJob.performLater();

    await t.interruptJobDuringStep(IteratingJob, ":rename", { cursor: 433 }, () =>
      t.assertEnqueuedJobs(1, { only: IteratingJob }, () => t.performEnqueuedJobs()),
    );

    assertEqual(
      "new_item_123 new_item_432 item_6565 item_3243 new_item_234 new_item_13 new_item_22".split(
        " ",
      ),
      IteratingRecord.records.map((r) => r.name),
    );

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(
      "new_item_123 new_item_432 new_item_6565 new_item_3243 new_item_234 new_item_13 new_item_22".split(
        " ",
      ),
      IteratingRecord.records.map((r) => r.name),
    );
  });

  it("linear steps", async ({ testCase: t }: Ctx) => {
    LinearJob.items = [];
    await LinearJob.performLater();

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(["item1", "item2", "item3", "item4"], LinearJob.items);
  });

  it("linear steps continues from last point", async ({ testCase: t }: Ctx) => {
    LinearJob.items = [];
    await LinearJob.performLater();

    await t.interruptJobAfterStep(LinearJob, ":step_one", () =>
      t.assertEnqueuedJobs(1, { only: LinearJob }, () => t.performEnqueuedJobs()),
    );

    assertEqual(["item1"], LinearJob.items);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(["item1", "item2", "item3", "item4"], LinearJob.items);
  });

  it("does not checkpoint after the last step", async ({ testCase: t }: Ctx) => {
    LinearJob.items = [];
    await LinearJob.performLater();

    await t.interruptJobAfterStep(LinearJob, ":step_three", () =>
      t.assertEnqueuedJobs(1, { only: LinearJob }, () => t.performEnqueuedJobs()),
    );

    await t.interruptJobAfterStep(LinearJob, ":step_four", () =>
      t.assertEnqueuedJobs(0, { only: LinearJob }, () => t.performEnqueuedJobs()),
    );

    assertEqual(["item1", "item2", "item3", "item4"], LinearJob.items);
  });

  it("runs with perform_now", async () => {
    LinearJob.items = [];
    await LinearJob.performNow();

    assertEqual(["item1", "item2", "item3", "item4"], LinearJob.items);
  });

  it("does not retry jobs that error without updating the cursor", async ({ testCase: t }: Ctx) => {
    DeletingJob.items = times(10, (i) => `item_${i}`);
    await DeletingJob.performLater();

    await t.assertEnqueuedJobs(0, { only: DeletingJob }, () =>
      assertRaises([StandardError], {}, () =>
        with_(
          adapterOf(t),
          {
            stopping: () => {
              if (t.isDuringStep(DeletingJob, ":delete")) throw new StandardError();
            },
          },
          () => t.performEnqueuedJobs(),
        ),
      ),
    );

    assertEqual(
      "item_1 item_2 item_3 item_4 item_5 item_6 item_7 item_8 item_9".split(" "),
      DeletingJob.items,
    );
  });

  it("interrupts without cursors", async ({ testCase: t }: Ctx) => {
    DeletingJob.items = times(10, (i) => `item_${i}`);
    await DeletingJob.performLater();

    await t.interruptJobDuringStep(DeletingJob, ":delete", () =>
      t.assertEnqueuedJobs(1, { only: DeletingJob }, () => t.performEnqueuedJobs()),
    );

    assertEqual(9, DeletingJob.items.length);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(0, DeletingJob.items.length);
  });

  it("saves progress when there is an error", async ({ testCase: t }: Ctx) => {
    IteratingRecord.records = iteratingRecords();

    await IteratingJob.performLater();

    await with_(
      adapterOf(t),
      {
        stopping: () => {
          if (t.isDuringStep(IteratingJob, ":rename", { cursor: 433 })) throw new StandardError();
        },
      },
      () => t.assertEnqueuedJobs(1, { only: IteratingJob }, () => t.performEnqueuedJobs()),
    );

    const job = adapterOf(t).enqueuedJobs[0];
    assertEqual(1, job["executions"]);

    assertEqual(
      "new_item_123 new_item_432 item_6565 item_3243 new_item_234 new_item_13 new_item_22".split(
        " ",
      ),
      IteratingRecord.records.map((r) => r.name),
    );

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(
      "new_item_123 new_item_432 new_item_6565 new_item_3243 new_item_234 new_item_13 new_item_22".split(
        " ",
      ),
      IteratingRecord.records.map((r) => r.name),
    );
  });

  it("does not retry a second error if the cursor did not advance", async ({
    testCase: t,
  }: Ctx) => {
    IteratingRecord.records = iteratingRecords();

    await IteratingJob.performLater({ raiseWhenCursor: 433 });

    await t.assertEnqueuedJobs(1, { only: IteratingJob }, () => t.performEnqueuedJobs());

    const job = adapterOf(t).enqueuedJobs[0];
    assertEqual(1, job["executions"]);

    await t.assertEnqueuedJobs(0, { only: IteratingJob }, () =>
      assertRaises([StandardError], {}, () => t.performEnqueuedJobs()),
    );
  });

  it("records the exception message as the exception_executions key when resuming after an error", async ({
    testCase: t,
  }: Ctx) => {
    IteratingRecord.records = iteratingRecords();

    await IteratingJob.performLater({ raiseWhenCursor: 433 });

    await t.assertEnqueuedJobs(1, { only: IteratingJob }, () => t.performEnqueuedJobs());

    const job = adapterOf(t).enqueuedJobs[0];
    assertEqual({ "Cursor error": 1 }, job["exception_executions"]);
  });

  it("logs interruptions after steps", async ({ testCase: t }: Ctx) => {
    LinearJob.items = [];
    await LinearJob.performLater();

    await t.interruptJobAfterStep(LinearJob, ":step_one", async () => {
      await t.performEnqueuedJobs();
      assertNoMatch("Resuming", t.logger.messages);
      assertMatch(/Step 'step_one' started/, t.logger.messages);
      assertMatch(/Step 'step_one' completed/, t.logger.messages);
      assertMatch(
        /Interrupted ActiveJob::TestContinuation::LinearJob \(Job ID: [0-9a-f-]{36}\) after 'step_one' \(stopping\)/,
        t.logger.messages,
      );
    });

    await t.performEnqueuedJobs();

    assertMatch(/Step 'step_one' skipped/, t.logger.messages);
    assertMatch(
      /Resuming ActiveJob::TestContinuation::LinearJob \(Job ID: [0-9a-f-]{36}\) after 'step_one'/,
      t.logger.messages,
    );
    assertMatch(/Step 'step_two' started/, t.logger.messages);
    assertMatch(/Step 'step_two' completed/, t.logger.messages);
  });

  it("logs interruptions during steps", async ({ testCase: t }: Ctx) => {
    IteratingRecord.records = iteratingRecords();
    await IteratingJob.performLater();

    await t.interruptJobDuringStep(IteratingJob, ":rename", { cursor: 433 }, async () => {
      await t.performEnqueuedJobs();
      assertNoMatch("Resuming", t.logger.messages);
      assertMatch(/Step 'rename' started/, t.logger.messages);
      assertMatch(/Step 'rename' interrupted at cursor '433'/, t.logger.messages);
      assertMatch(
        /Interrupted ActiveJob::TestContinuation::IteratingJob \(Job ID: [0-9a-f-]{36}\) at 'rename', cursor '433' \(stopping\)/,
        t.logger.messages,
      );
    });

    await t.performEnqueuedJobs();
    assertMatch(
      /Resuming ActiveJob::TestContinuation::IteratingJob \(Job ID: [0-9a-f-]{36}\) at 'rename', cursor '433'/,
      t.logger.messages,
    );
    assertMatch(/Step 'rename' resumed from cursor '433'/, t.logger.messages);
    assertMatch(/Step 'rename' completed/, t.logger.messages);
  });

  it("duplicate steps raise an error", async ({ testCase: t }: Ctx) => {
    await DuplicateStepJob.performLater();

    const exception = await assertRaises([Continuation.InvalidStepError], {}, () =>
      t.performEnqueuedJobs(),
    );

    assertEqual("Step 'duplicate' has already been encountered", exception.message);
  });

  it("nested steps raise an error", async ({ testCase: t }: Ctx) => {
    await NestedStepsJob.performLater();

    const exception = await assertRaises([Continuation.InvalidStepError], {}, () =>
      t.performEnqueuedJobs(),
    );

    assertEqual("Step 'inner_step' is nested inside step 'outer_step'", exception.message);
  });

  it("string named steps raise an error", async ({ testCase: t }: Ctx) => {
    await StringStepNameJob.performLater();

    const exception = await assertRaises([Continuation.InvalidStepError], {}, () =>
      t.performEnqueuedJobs(),
    );

    assertEqual("Step 'string_step_name' must be a Symbol, found 'String'", exception.message);
  });

  it("unexpected step on resumption raises an error", async ({ testCase: t }: Ctx) => {
    await ResumeWrongStepJob.performLater();

    await t.interruptJobDuringStep(ResumeWrongStepJob, ":iterating", { cursor: 2 }, () =>
      t.performEnqueuedJobs(),
    );

    const exception = await assertRaises([Continuation.InvalidStepError], {}, () =>
      t.performEnqueuedJobs(),
    );

    assertEqual("Step 'unexpected' found, expected to resume from 'iterating'", exception.message);
  });

  it("steps not matching previously completed raises an error", async ({ testCase: t }: Ctx) => {
    await ChangedStepOrderJob.performLater();

    await t.interruptJobAfterStep(ChangedStepOrderJob, ":step_three", () =>
      t.performEnqueuedJobs(),
    );

    const exception = await assertRaises([Continuation.InvalidStepError], {}, () =>
      t.performEnqueuedJobs(),
    );

    assertEqual(
      "Step 'step_two_and_a_half' found, expected to see 'step_three'",
      exception.message,
    );
  });

  it("cursor must implement succ to advance", async ({ testCase: t }: Ctx) => {
    await t.performEnqueuedJobs({}, async () => {
      await assertRaises([Continuation.UnadvanceableCursorError], {}, () =>
        AdvancingJob.performLater(null),
      );

      await assertRaises([Continuation.UnadvanceableCursorError], {}, () =>
        AdvancingJob.performLater(1.1),
      );

      await assertRaises([Continuation.UnadvanceableCursorError], {}, () =>
        AdvancingJob.performLater(null, 1.1),
      );

      await assertNothingRaised(() => AdvancingJob.performLater(1));

      await assertNothingRaised(() => AdvancingJob.performLater(null, 1));
    });
  });

  it("deserializes a job with no continuation", async ({ testCase: t }: Ctx) => {
    DeletingJob.items = times(10, (i) => `item_${i}`);
    await DeletingJob.performLater();

    adapterOf(t).enqueuedJobs.forEach((job) => delete job["continuation"]);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(0, DeletingJob.items.length);
  });

  it("nested cursor", async ({ testCase: t }: Ctx) => {
    NestedCursorJob.items = [
      times(3, (i) => `subitem_0_${i}`),
      times(1, (i) => `subitem_1_${i}`),
      times(2, (i) => `subitem_2_${i}`),
    ];
    await NestedCursorJob.performLater();

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(
      [
        ["new_subitem_0_0", "new_subitem_0_1", "new_subitem_0_2"],
        ["new_subitem_1_0"],
        ["new_subitem_2_0", "new_subitem_2_1"],
      ],
      NestedCursorJob.items,
    );
  });

  it("nested cursor resumes", async ({ testCase: t }: Ctx) => {
    NestedCursorJob.items = [
      times(3, (i) => `subitem_0_${i}`),
      times(1, (i) => `subitem_1_${i}`),
      times(2, (i) => `subitem_2_${i}`),
    ];

    await NestedCursorJob.performLater();

    await t.interruptJobDuringStep(NestedCursorJob, ":updating_sub_items", { cursor: [0, 2] }, () =>
      t.assertEnqueuedJobs(1, {}, () => t.performEnqueuedJobs()),
    );

    assertEqual(
      [
        ["new_subitem_0_0", "new_subitem_0_1", "subitem_0_2"],
        ["subitem_1_0"],
        ["subitem_2_0", "subitem_2_1"],
      ],
      NestedCursorJob.items,
    );

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(
      [
        ["new_subitem_0_0", "new_subitem_0_1", "new_subitem_0_2"],
        ["new_subitem_1_0"],
        ["new_subitem_2_0", "new_subitem_2_1"],
      ],
      NestedCursorJob.items,
    );
  });

  it("iterates over array cursor", async ({ testCase: t }: Ctx) => {
    ArrayCursorJob.items = [];

    const objects = [
      Symbol.for("hello"),
      "world",
      1,
      1.2,
      null,
      true,
      false,
      [1, 2, 3],
      { a: 1, b: 2, c: 3 },
    ];

    await ArrayCursorJob.performLater(objects);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(objects, ArrayCursorJob.items);
  });

  it("interrupts and resumes array cursor", async ({ testCase: t }: Ctx) => {
    ArrayCursorJob.items = [];

    const objects = [
      Symbol.for("hello"),
      "world",
      1,
      1.2,
      null,
      true,
      false,
      [1, 2, 3],
      { a: 1, b: 2, c: 3 },
    ];

    await ArrayCursorJob.performLater(objects);

    await t.assertEnqueuedJobs(1, { only: ArrayCursorJob }, () =>
      t.interruptJobDuringStep(ArrayCursorJob, ":iterate_objects", { cursor: 3 }, () =>
        t.performEnqueuedJobs(),
      ),
    );

    assertEqual(objects.slice(0, 3), ArrayCursorJob.items);

    await t.assertEnqueuedJobs(0, { only: ArrayCursorJob }, () => t.performEnqueuedJobs());

    assertEqual(objects, ArrayCursorJob.items);
  });

  it("limits resumes", async ({ testCase: t }: Ctx) => {
    await LimitedResumesJob.performLater(10);

    await t.interruptJobDuringStep(LimitedResumesJob, ":iterate", { cursor: 1 }, () =>
      t.assertEnqueuedJobs(1, { only: LimitedResumesJob }, () => t.performEnqueuedJobs()),
    );

    await t.interruptJobDuringStep(LimitedResumesJob, ":iterate", { cursor: 2 }, () =>
      t.assertEnqueuedJobs(1, { only: LimitedResumesJob }, () => t.performEnqueuedJobs()),
    );

    await t.interruptJobDuringStep(LimitedResumesJob, ":iterate", { cursor: 3 }, () =>
      t.assertEnqueuedJobs(0, { only: LimitedResumesJob }, async () => {
        const exception = await assertRaises([Continuation.ResumeLimitError], {}, () =>
          t.performEnqueuedJobs(),
        );

        assertEqual("Job was resumed a maximum of 2 times", exception.message);
      }),
    );
  });

  it("limits resumes due to errors", async ({ testCase: t }: Ctx) => {
    await LimitedResumesJob.performLater(10);

    const stoppingAt = (cursor: number) => ({
      stopping: () => {
        if (t.isDuringStep(LimitedResumesJob, ":iterate", { cursor })) throw new StandardError();
      },
    });

    await with_(adapterOf(t), stoppingAt(1), () =>
      t.assertEnqueuedJobs(1, { only: LimitedResumesJob }, () => t.performEnqueuedJobs()),
    );

    await with_(adapterOf(t), stoppingAt(2), () =>
      t.assertEnqueuedJobs(1, { only: LimitedResumesJob }, () => t.performEnqueuedJobs()),
    );

    await with_(adapterOf(t), stoppingAt(3), () =>
      t.assertEnqueuedJobs(0, { only: LimitedResumesJob }, async () => {
        const exception = await assertRaises([Continuation.ResumeLimitError], {}, () =>
          t.performEnqueuedJobs(),
        );

        assertEqual("Job was resumed a maximum of 2 times", exception.message);
      }),
    );
  });

  it("does not resume after an error", async ({ testCase: t }: Ctx) => {
    await with_(LimitedResumesJob, { resumeErrorsAfterAdvancing: false }, async () => {
      await LimitedResumesJob.performLater(10);

      await with_(
        adapterOf(t),
        {
          stopping: () => {
            if (t.isDuringStep(LimitedResumesJob, ":iterate", { cursor: 5 })) {
              throw new StandardError("boom");
            }
          },
        },
        () =>
          t.assertEnqueuedJobs(0, { only: LimitedResumesJob }, async () => {
            const exception = await assertRaises([StandardError], {}, () =>
              t.performEnqueuedJobs(),
            );

            assertEqual("boom", exception.message);
          }),
      );
    });
  });

  it("resume options", async ({ testCase: t }: Ctx) => {
    await with_(LimitedResumesJob, { resumeOptions: { queue: ":other", wait: 8 } }, async () => {
      freezeTime();

      await LimitedResumesJob.performLater(10);

      await t.interruptJobDuringStep(LimitedResumesJob, ":iterate", { cursor: 1 }, () =>
        t.assertEnqueuedWith(
          { job: LimitedResumesJob, queue: ":other", at: Time.now().plus(seconds(8)) },
          () => t.performEnqueuedJobs(),
        ),
      );
    });
  });

  it("runs isolated step separately", async ({ testCase: t }: Ctx) => {
    IsolatedStepsJob.items = [];
    await IsolatedStepsJob.performLater(":step_three");

    await t.assertEnqueuedJobs(1, { only: IsolatedStepsJob }, () => t.performEnqueuedJobs());

    assertEqual(["step_one", "step_two"], IsolatedStepsJob.items);

    await t.assertEnqueuedJobs(1, {}, () => t.performEnqueuedJobs());

    assertEqual(["step_one", "step_two", "step_three"], IsolatedStepsJob.items);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(["step_one", "step_two", "step_three", "step_four"], IsolatedStepsJob.items);
    assertMatch(
      /Interrupted ActiveJob::TestContinuation::IsolatedStepsJob \(Job ID: [0-9a-f-]{36}\) after 'step_two' \(isolating\)/,
      t.logger.messages,
    );
    assertMatch(
      /Interrupted ActiveJob::TestContinuation::IsolatedStepsJob \(Job ID: [0-9a-f-]{36}\) after 'step_three' \(isolating\)/,
      t.logger.messages,
    );
  });

  it("runs initial and final isolated steps separately", async ({ testCase: t }: Ctx) => {
    IsolatedStepsJob.items = [];
    await IsolatedStepsJob.performLater(":step_one", ":step_four");

    await t.assertEnqueuedJobs(1, { only: IsolatedStepsJob }, () => t.performEnqueuedJobs());

    assertEqual(["step_one"], IsolatedStepsJob.items);

    await t.assertEnqueuedJobs(1, {}, () => t.performEnqueuedJobs());

    assertEqual(["step_one", "step_two", "step_three"], IsolatedStepsJob.items);

    await t.assertEnqueuedJobs(0, {}, () => t.performEnqueuedJobs());

    assertEqual(["step_one", "step_two", "step_three", "step_four"], IsolatedStepsJob.items);
  });
});
