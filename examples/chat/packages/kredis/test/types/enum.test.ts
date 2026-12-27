import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import { type Enum, type EnumPredicates, InvalidDefault } from "../../lib/types/enum.js";
import "../test-helper.js";

describe("EnumTest", () => {
  let enum_: Enum & EnumPredicates<"one" | "two" | "three">;

  beforeEach(async () => {
    enum_ = await Kredis.enum("myenum", { values: ["one", "two", "three"], default: "one" });
  });

  it("default", async () => {
    expect(await enum_.value()).toEqual("one");
  });

  it("default via proc", async () => {
    enum_ = await Kredis.enum("myenum2", {
      values: ["one", "two", "three"],
      default: () => "two",
    });
    expect(await enum_.value()).toEqual("two");
  });

  it("default can be nil", async () => {
    const enum_ = await Kredis.enum("myenum3", { values: [1, 2, 3], default: null });
    expect(await enum_.value()).toBeNull();
  });

  it("default value has to be valid if not nil", async () => {
    await expect(Kredis.enum("myenum4", { values: [1, 2, 3], default: 4 })).rejects.toThrow(
      InvalidDefault,
    );
  });

  it("predicates", async () => {
    expect(await enum_.isOne()).toBeTruthy();

    await enum_.setValue("two");
    expect(await enum_.isTwo()).toBeTruthy();

    expect(await enum_.isThree()).toBeFalsy();

    await enum_.threeBang();
    expect(await enum_.isThree()).toBeTruthy();

    expect(await enum_.isTwo()).toBeFalsy();
  });

  it("validated value", async () => {
    expect(await enum_.isOne()).toBeTruthy();

    await enum_.setValue("nonesense");
    expect(await enum_.isOne()).toBeTruthy();
  });

  it("reset", async () => {
    await enum_.setValue("two");
    expect(await enum_.isTwo()).toBeTruthy();

    await enum_.reset();
    expect(await enum_.isOne()).toBeTruthy();
  });

  it("exists?", async () => {
    const enum_ = await Kredis.enum("numbers", { values: ["one", "two", "three"], default: null });
    expect(await enum_.isExists()).toBeFalsy();

    await enum_.setValue("one");
    expect(await enum_.isExists()).toBeTruthy();
  });
});
