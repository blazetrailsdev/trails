import { beforeEach, describe, expect, it, vi } from "vitest";
import { Flipper } from "../../../../lib/flipper.js";

const { IntervalSynchronizer } = Flipper.Adapters.Sync;

describe("Flipper::Adapters::Sync::IntervalSynchronizer", () => {
  const interval = 10;
  let events: number[];
  let now: number;
  let subject: InstanceType<typeof IntervalSynchronizer>;

  const stubNow = (value: number) =>
    vi.spyOn(subject as unknown as { now(): number }, "now").mockReturnValue(value);

  beforeEach(() => {
    events = [];
    subject = new IntervalSynchronizer(() => events.push(now), { interval });
    now = subject["now"]();
    stubNow(now);
  });

  it("synchronizes on first call", async () => {
    expect(events.length).toBe(0);
    await subject.call();
    expect(events.length).toBe(1);
  });

  it("only invokes wrapped synchronizer every interval seconds", async () => {
    await subject.call();
    events.length = 0;

    for (let i = 1; i <= interval; i++) {
      stubNow(now + i - 1);
      await subject.call();
    }
    expect(events.length).toBe(0);

    stubNow(now + interval);
    await subject.call();
    expect(events.length).toBe(1);
  });
});
