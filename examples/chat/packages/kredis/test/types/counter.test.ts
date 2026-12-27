import { beforeEach, describe, expect, it } from "vitest";
import { Duration } from "@blazetrails/activesupport";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Kredis } from "../../lib/kredis.js";
import type { Counter } from "../../lib/types/counter.js";
import { sleep, stubRedisDown } from "../test-helper.js";

describe("CounterTest", () => {
  let counter: Counter;

  beforeEach(async () => {
    counter = await Kredis.counter("mycounter");
  });

  it("increment", async () => {
    expect(await counter.value()).toEqual(0);

    await counter.increment();
    expect(await counter.value()).toEqual(1);

    await counter.increment();
    expect(await counter.value()).toEqual(2);

    expect(await counter.increment()).toEqual(3);
  });

  it("increment by 2", async () => {
    expect(await counter.value()).toEqual(0);

    await counter.increment({ by: 2 });
    expect(await counter.value()).toEqual(2);

    expect(await counter.increment({ by: 2 })).toEqual(4);
  });

  it("decrement", async () => {
    expect(await counter.value()).toEqual(0);

    await counter.decrement();
    expect(await counter.value()).toEqual(-1);

    expect(await counter.decrement()).toEqual(-2);
  });

  it("decrement by 2", async () => {
    expect(await counter.value()).toEqual(0);

    await counter.decrement({ by: 2 });
    expect(await counter.value()).toEqual(-2);

    expect(await counter.decrement({ by: 2 })).toEqual(-4);
  });

  it("expiring counter", async () => {
    counter = await Kredis.counter("mycounter", { expiresIn: Duration.seconds(1) });

    await counter.increment();
    expect(await counter.value()).toEqual(1);

    await sleep(0.5);

    await counter.increment();
    expect(await counter.value()).toEqual(2);

    await sleep(0.6);

    expect(await counter.value()).toEqual(0);
  });

  it("reset", async () => {
    await counter.increment();
    expect(await counter.value()).toEqual(1);

    await counter.reset();
    expect(await counter.value()).toEqual(0);
  });

  it("failing open", async () => {
    await stubRedisDown(counter, () => counter.increment());
    expect(await counter.value()).toEqual(0);
  });

  it("exists?", async () => {
    expect(await counter.isExists()).toBeFalsy();

    await counter.increment();
    expect(await counter.isExists()).toBeTruthy();
  });

  it("default value", async () => {
    counter = await Kredis.counter("mycounter", { default: 10 });
    expect(await counter.value()).toEqual(10);
  });

  it("expiring counter with default", async () => {
    counter = await Kredis.counter("mycounter", {
      default: () => 10,
      expiresIn: Duration.seconds(1),
    });

    await counter.increment();
    expect(await counter.value()).toEqual(11);

    await sleep(0.5);

    await counter.increment();
    expect(await counter.value()).toEqual(12);

    await sleep(0.5);

    expect(await counter.value()).toEqual(0);
  });

  it("default via proc", async () => {
    counter = await Kredis.counter("mycounter", { default: () => 10 });
    expect(await counter.value()).toEqual(10);
    await counter.decrement();
    expect(await counter.value()).toEqual(9);
  });

  it("concurrent initialization with default", async () => {
    const threads = Array.from(
      { length: 5 },
      () => new Thread(async () => (await Kredis.counter("mycounter", { default: 5 })).increment()),
    );
    for (const thread of threads) await thread.join();

    expect(await (await Kredis.counter("mycounter")).value()).toEqual(10);
  });
});
