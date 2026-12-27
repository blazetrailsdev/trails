import type {} from "@blazetrails/vitest-matchers";
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Duration } from "@blazetrails/activesupport";
import { assertChanges, assertNoChanges } from "@blazetrails/activesupport/testing/assertions";
import { Date as RubyDate, type Time } from "@blazetrails/date";
import { toD } from "@blazetrails/ruby-compat/big-decimal";
import { Kredis } from "../../lib/kredis.js";
import { InvalidType } from "../../lib/type-casting.js";
import { sleep, stubRedisDown } from "../test-helper.js";

function midnight(days: number): Time {
  return (Duration.days(days).fromNow() as Time).midnight();
}

describe("ScalarTest", () => {
  it("string", async () => {
    const string = await Kredis.scalar("myscalar");
    await string.setValue("Something!");
    expect(await string.value()).toEqual("Something!");
  });

  it("integer", async () => {
    const integer = await Kredis.scalar("myscalar", { typed: "integer" });
    await integer.setValue(5);
    expect(await integer.value()).toEqual(5);
  });

  it("decimal", async () => {
    const decimal = await Kredis.decimal("myscalar");
    await decimal.setValue(toD(5));
    expect(await decimal.value()).toEqualRuby(toD(5));
  });

  it("float", async () => {
    const float = await Kredis.float("myscalar");
    await float.setValue(5.7);
    expect(await float.value()).toEqual(5.7);
  });

  it("boolean", async () => {
    const boolean = await Kredis.boolean("myscalar");
    await boolean.setValue(true);
    expect(await boolean.value()).toEqual(true);
    await boolean.setValue(false);
    expect(await boolean.value()).toEqual(false);
    await boolean.setValue("t");
    expect(await boolean.value()).toEqual(true);
    await boolean.setValue("false");
    expect(await boolean.value()).toEqual(false);
  });

  it("boolean casting", async () => {
    const boolean = await Kredis.boolean("myscalar");

    await boolean.setValue(true);
    expect(await boolean.get()).toEqual("1");

    await boolean.setValue(false);
    expect(await boolean.get()).toEqual("0");

    await boolean.set("true");
    expect(await boolean.value()).toEqual(true);

    await boolean.set("false");
    expect(await boolean.value()).toEqual(false);
  });

  it("datetime", async () => {
    const datetime = await Kredis.datetime("myscalar");
    await datetime.setValue(midnight(5));
    expect(await datetime.value()).toEqualRuby(midnight(5));

    await datetime.setValue((await datetime.value()).plus(Duration.seconds(0.5)));
    expect(await datetime.value()).toEqualRuby(midnight(5).plus(Duration.seconds(0.5)));

    await datetime.setValue(null);
    expect(await datetime.value()).toBeNull();
  });

  it("datetime casting Dates", async () => {
    const datetime = await Kredis.datetime("myscalar");
    await datetime.setValue(RubyDate.current());
    expect(await datetime.value()).toEqualRuby(RubyDate.current().toTime());
  });

  it("json", async () => {
    const json = await Kredis.json("myscalar");
    await json.setValue({ one: 1, string: "hello" });
    expect(await json.value()).toEqual({ one: 1, string: "hello" });

    await json.setValue({ json_class: "String", raw: [97, 98, 99] });
    expect(await json.value()).toEqual({ json_class: "String", raw: [97, 98, 99] });
  });

  it("invalid type", async () => {
    const nothere = await Kredis.scalar("myscalar", { typed: "nothere" });
    await expect(nothere.setValue(true)).rejects.toThrow(InvalidType);

    await expect(nothere.value()).rejects.toThrow(InvalidType);
  });

  it("assigned?", async () => {
    const string = await Kredis.string("myscalar");
    expect(await string.isAssigned()).toBeFalsy();

    await string.setValue("Something!");
    expect(await string.isAssigned()).toBeTruthy();
  });

  it("clear", async () => {
    const string = await Kredis.string("myscalar");
    await string.setValue("Something!");
    await string.clear();
    expect(await string.isAssigned()).toBeFalsy();
  });

  it("default", async () => {
    const integer = await Kredis.scalar("myscalar", { typed: "integer", default: 8 });
    expect(await integer.value()).toEqual(8);

    await integer.setValue(5);
    expect(await integer.value()).toEqual(5);

    await integer.clear();
    expect(await integer.value()).toEqual(8);

    expect((await integer.value()).toString()).toEqual("8");
    await integer.clear();

    const json = await Kredis.json("myscalar", { default: { one: 1, string: "hello" } });
    expect(await json.value()).toEqual({ one: 1, string: "hello" });
  });

  it("default via proc", async () => {
    const integer = await Kredis.scalar("myscalar", { typed: "integer", default: () => 8 });
    expect(await integer.value()).toEqual(8);

    await integer.setValue(5);
    expect(await integer.value()).toEqual(5);

    await integer.clear();
    expect(await integer.value()).toEqual(8);

    await integer.clear();

    const json = await Kredis.json("myscalar", { default: () => ({ one: 1, string: "hello" }) });
    expect(await json.value()).toEqual({ one: 1, string: "hello" });
  });

  it("does not cache proc results after clear", async () => {
    const hex = await Kredis.scalar("myscalar", {
      default: () => randomBytes(16).toString("hex"),
    });
    const originalDefaultValue = await hex.value();
    expect(await hex.value()).toEqual(originalDefaultValue);
    await hex.clear();
    expect(await hex.value()).not.toEqual(originalDefaultValue);
  });

  it("returns default when failing open", async () => {
    const integer = await Kredis.scalar("myscalar", { typed: "integer", default: 8 });
    await integer.setValue(42);

    await stubRedisDown(integer, async () => expect(await integer.value()).toEqual(8));
  });

  it("telling a scalar to expire in a relative amount of time", async () => {
    const string = await Kredis.scalar("myscalar", { default: "unassigned" });
    await string.setValue("assigned");
    await assertChanges(
      () => string.value(),
      null,
      { from: "assigned", to: "unassigned" },
      async () => {
        await string.expireIn(Duration.seconds(1));
        await sleep(1.1);
      },
    );
  });

  it("telling a scaler to expire at a specific point in time", async () => {
    const string = await Kredis.scalar("myscalar", { default: "unassigned" });
    await string.setValue("assigned");
    await assertChanges(
      () => string.value(),
      null,
      { from: "assigned", to: "unassigned" },
      async () => {
        await string.expireAt(Duration.seconds(1).fromNow());
        await sleep(1.1);
      },
    );
  });

  it("configuring a scaler to always expire after assignment", async () => {
    const foreverString = await Kredis.scalar("forever", {
      default: "unassigned",
      expiresIn: null,
    });
    const ephemeralString = await Kredis.scalar("ephemeral", {
      default: "unassigned",
      expiresIn: Duration.seconds(1),
    });

    await foreverString.setValue("assigned");
    await ephemeralString.setValue("assigned");

    await assertNoChanges(
      () => foreverString.value(),
      null,
      {},
      async () => {
        await assertChanges(
          () => ephemeralString.value(),
          null,
          { from: "assigned", to: "unassigned" },
          () => sleep(1.1),
        );
      },
    );
  });

  it("all scalar types can be configured with expires_in", async () => {
    const duration = Duration.seconds(1);
    await Kredis.scalar("ephemeral", { expiresIn: duration });

    let scalar = await Kredis.string("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.integer("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.decimal("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.float("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.boolean("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.datetime("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);

    scalar = await Kredis.json("ephemeral", { expiresIn: duration });
    expect(scalar.expiresIn).toEqualRuby(duration);
  });
});
