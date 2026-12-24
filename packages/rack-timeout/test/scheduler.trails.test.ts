import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it } from "vitest";
import { MonotonicTime, Scheduler } from "../lib/rack-timeout.js";

describe("Rack::Timeout::Scheduler (trails)", () => {
  it("runs events in the order they fall due", async () => {
    const scheduler = new Scheduler();
    const order: string[] = [];
    const now = MonotonicTime.fsecs();
    await scheduler.schedule(new Scheduler.RunEvent(now + 0.06, () => order.push("late")));
    await scheduler.schedule(new Scheduler.RunEvent(now + 0.02, () => order.push("early")));
    await scheduler.join();
    expect(order).toEqual(["early", "late"]);
  });

  it("does not run a cancelled event", async () => {
    const scheduler = new Scheduler();
    let ran = false;
    const event = await scheduler.runIn(0.5, () => (ran = true));
    event.cancelBang();
    await scheduler.join();
    expect(ran).toBe(false);
  });

  it("delay moves a scheduled event and answers nil for one that ran", async () => {
    const scheduler = new Scheduler();
    const order: string[] = [];
    const event = await scheduler.runIn(0.5, () => order.push("delayed"));
    await scheduler.runIn(0.5, () => order.push("other"));
    expect(await scheduler.delay(event, 0.2)).toBe(event);
    await scheduler.join();
    expect(order).toEqual(["other", "delayed"]);
    expect(await scheduler.delay(event, 1)).toBeNull();
  });

  it("repeats an event until it is cancelled", async () => {
    const scheduler = new Scheduler();
    let runs = 0;
    const event = await scheduler.runEvery(0.02, () => (runs += 1));
    while (runs < 3) await rbFSleep(0.01);
    event.cancelBang();
    const seen = runs;
    await scheduler.join();
    expect(runs).toBe(seen);
  });

  it("Timeout.timeout raises its own error and passes a result through", async () => {
    expect(await Scheduler.Timeout.timeout(5, () => "value")).toBe("value");
    await expect(Scheduler.Timeout.timeout(0.02, () => rbFSleep())).rejects.toThrow(
      Scheduler.Timeout.Error,
    );
  });
});
