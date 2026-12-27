import { describe, expect, it } from "vitest";
import { include, type Extended } from "@blazetrails/activesupport";
import { Attributes } from "../lib/kredis.js";
import type { Counter } from "../lib/types/counter.js";
import type { Enum } from "../lib/types/enum.js";
import type { Flag } from "../lib/types/flag.js";
import type { Hash } from "../lib/types/hash.js";
import type { List } from "../lib/types/list.js";
import type { Scalar } from "../lib/types/scalar.js";
import type { Set } from "../lib/types/set.js";
import type { Slots } from "../lib/types/slots.js";
import "./test-helper.js";

type ClassMethods = Extended<typeof Attributes.ClassMethods>;

class Person {
  static {
    include(this, Attributes);
    Object.defineProperty(this, "name", { value: "Person" });
  }

  get id(): number {
    return 8;
  }
}

describe("AttributesCallbacksTest", () => {
  async function assertCallbackExecutedFor<T>(
    attributeType: keyof ClassMethods,
    kind: "proc" | "method",
    executor: (type: T) => unknown,
    options: Record<string, unknown> = {},
  ): Promise<void> {
    let called = false;

    const NewPerson = class extends Person {
      static {
        Object.defineProperty(this, "name", { value: "Person" });
        (this as unknown as Record<string, (name: string, options: object) => void>)[attributeType](
          "type",
          { ...options, afterChange: kind === "proc" ? () => (called = true) : ":changed" },
        );
      }
      declare type: () => Promise<T>;

      changed(): void {
        called = true;
      }
    };

    await executor(await new NewPerson().type());
    expect(called).toBeTruthy();
  }

  it("list with after_change callback", async () => {
    await assertCallbackExecutedFor<List>("kredisList", "proc", (type) =>
      type.append(["david", "kasper"]),
    );
    await assertCallbackExecutedFor<List>("kredisList", "method", (type) =>
      type.push(["david", "kasper"]),
    );
  });

  it("unique_list with after_change callback", async () => {
    await assertCallbackExecutedFor<List>("kredisUniqueList", "proc", (type) =>
      type.append(["david", "kasper"]),
    );
    await assertCallbackExecutedFor<List>("kredisUniqueList", "method", (type) =>
      type.push(["david", "kasper"]),
    );
  });

  it("flag with after_change callback", async () => {
    await assertCallbackExecutedFor<Flag>("kredisFlag", "proc", (type) => type.mark());
    await assertCallbackExecutedFor<Flag>("kredisFlag", "method", (type) => type.mark());
  });

  it("string with after_change callback", async () => {
    await assertCallbackExecutedFor<Scalar>("kredisString", "proc", (type) =>
      type.setValue("Copenhagen"),
    );
    await assertCallbackExecutedFor<Scalar>("kredisString", "method", (type) =>
      type.setValue("Copenhagen"),
    );
  });

  it("slot with after_change callback", async () => {
    await assertCallbackExecutedFor<Slots>("kredisSlot", "proc", (type) => type.reserve());
    await assertCallbackExecutedFor<Slots>("kredisSlot", "method", (type) => type.reserve());
  });

  it("enum with after_change callback", async () => {
    const options = { values: ["bright", "blue", "black"], default: "bright" };
    await assertCallbackExecutedFor<Enum>(
      "kredisEnum",
      "proc",
      (type) => type.setValue("blue"),
      options,
    );
    await assertCallbackExecutedFor<Enum>(
      "kredisEnum",
      "method",
      (type) => type.setValue("blue"),
      options,
    );
  });

  it("set with after_change callback", async () => {
    await assertCallbackExecutedFor<Set>("kredisSet", "proc", (type) => type.add("paris"));
    await assertCallbackExecutedFor<Set>("kredisSet", "method", (type) => type.push("paris"));
  });

  it("json with after_change callback", async () => {
    await assertCallbackExecutedFor<Scalar>("kredisJson", "proc", (type) =>
      type.setValue({ color: "red", count: 2 }),
    );
    await assertCallbackExecutedFor<Scalar>("kredisJson", "method", (type) =>
      type.setValue({ color: "red", count: 2 }),
    );
  });

  it("counter with after_change callback", async () => {
    await assertCallbackExecutedFor<Counter>("kredisCounter", "proc", (type) => type.increment());
    await assertCallbackExecutedFor<Counter>("kredisCounter", "method", (type) => type.increment());
  });

  it("hash with after_change callback", async () => {
    await assertCallbackExecutedFor<Hash>("kredisHash", "proc", (type) =>
      type.update({ space_invaders: 100, pong: 42 }),
    );
    await assertCallbackExecutedFor<Hash>("kredisHash", "method", (type) =>
      type.update({ space_invaders: 100, pong: 42 }),
    );

    await assertCallbackExecutedFor<Hash>("kredisHash", "proc", (type) =>
      type.set("space_invaders", 0),
    );
    await assertCallbackExecutedFor<Hash>("kredisHash", "method", (type) =>
      type.set("space_invaders", 0),
    );

    await assertCallbackExecutedFor<Hash>("kredisHash", "proc", (type) => type.delete("key"));

    await assertCallbackExecutedFor<Hash>("kredisHash", "method", (type) => type.remove());
  });
});
