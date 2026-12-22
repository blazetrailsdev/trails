import { CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { expect, it } from "vitest";
import { Distributed, type Generic } from "../helper.js";

export function Himport(t: Generic): void {
  const r = () => t.r;

  if (!(t instanceof Distributed)) {
    it("himport prepare returns ok", () =>
      t.targetVersion("8.9", async () => {
        expect(await r().himportPrepare("fs", ["f1", "f2"])).toBe("OK");
      }));
  }

  it("himport basic ingestion", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("shared", ["name", "email", "age"]);

      expect(await r().himportSet("shared:1", "shared", ["alice", "alice@example.com", "25"])).toBe(
        "OK",
      );
      expect(await r().himportSet("shared:2", "shared", ["bob", "bob@example.com", "30"])).toBe(
        "OK",
      );

      expect(await r().hgetall("shared:1")).toEqual({
        name: "alice",
        email: "alice@example.com",
        age: "25",
      });
      expect(await r().hget("shared:2", "name")).toBe("bob");
    }));

  it("himport set accepts splat and array", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", "f1", "f2");

      expect(await r().himportSet("k1", "fs", "v1", "v2")).toBe("OK");
      expect(await r().himportSet("k2", "fs", ["v1", "v2"])).toBe("OK");
      expect(await r().hgetall("k2")).toEqual(await r().hgetall("k1"));
    }));

  it("himport multiple fieldsets are independent", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("users", ["name", "age"]);
      await r().himportPrepare("events", ["type", "payload", "ts"]);

      await r().himportSet("u:1", "users", ["alice", "25"]);
      await r().himportSet("e:1", "events", ["click", "body", "123"]);

      expect(await r().hgetall("u:1")).toEqual({ name: "alice", age: "25" });
      expect(await r().hgetall("e:1")).toEqual({ type: "click", payload: "body", ts: "123" });
    }));

  it("himport prepare replaces existing fieldset", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1", "f2"]);
      expect(await r().himportSet("k1", "fs", ["v1", "v2"])).toBe("OK");

      await r().himportPrepare("fs", ["other"]);
      expect(await r().himportSet("k2", "fs", ["v"])).toBe("OK");
      expect(await r().hgetall("k2")).toEqual({ other: "v" });

      const error = await assertRaises(() => r().himportSet("k3", "fs", ["v1", "v2"]));
      expect(error.message).toMatch(/value count/);
    }));

  it("himport positional pairing", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("order1", ["a", "b", "c"]);
      await r().himportPrepare("order2", ["c", "b", "a"]);

      await r().himportSet("order:key1", "order1", ["va1", "vb1", "vc1"]);
      await r().himportSet("order:key2", "order2", ["vc2", "vb2", "va2"]);

      expect(await r().hget("order:key1", "a")).toBe("va1");
      expect(await r().hget("order:key2", "a")).toBe("va2");
      expect(await r().hget("order:key1", "c")).toBe("vc1");
      expect(await r().hget("order:key2", "c")).toBe("vc2");
    }));

  it("himport empty strings are valid", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("", ["", "f"]);

      expect(await r().himportSet("empty:1", "", ["", "v"])).toBe("OK");
      expect(await r().hgetall("empty:1")).toEqual({ "": "", f: "v" });
    }));

  it("himport set is full replace", () =>
    t.targetVersion("8.9", async () => {
      await r().hset("k1", "stale", "field");
      await r().himportPrepare("fs", ["f1"]);

      expect(await r().himportSet("k1", "fs", ["v"])).toBe("OK");
      expect(await r().hgetall("k1")).toEqual({ f1: "v" });
    }));

  if (!(t instanceof Distributed)) {
    it("himport discard semantics", () =>
      t.targetVersion("8.9", async () => {
        await r().himportPrepare("fs", ["f1"]);
        await r().himportSet("k1", "fs", ["v"]);

        expect(await r().himportDiscard("fs")).toBe(1);
        expect(await r().himportDiscard("fs")).toBe(0);

        const error = await assertRaises(() => r().himportSet("k2", "fs", ["v"]));
        expect(error.message).toMatch(/no such fieldset/);

        expect(await r().hgetall("k1")).toEqual({ f1: "v" });
      }));

    it("himport discard all counts", () =>
      t.targetVersion("8.9", async () => {
        await r().himportPrepare("fs1", ["f1"]);
        await r().himportPrepare("fs2", ["f1", "f2"]);

        expect(await r().himportDiscardAll()).toBe(2);
        expect(await r().himportDiscardAll()).toBe(0);
      }));
  }

  it("himport set unknown fieldset error", () =>
    t.targetVersion("8.9", async () => {
      const error = await assertRaises(() => r().himportSet("k1", "never-prepared", ["v"]));
      expect(error.message).toMatch(/no such fieldset/);
    }));

  it("himport value count mismatch error", () =>
    t.targetVersion("8.9", async () => {
      await r().himportPrepare("fs", ["f1", "f2"]);

      const error = await assertRaises(() => r().himportSet("k1", "fs", ["only-one"]));
      expect(error.message).toMatch(/value count/);
    }));

  it("himport duplicate field error", () =>
    t.targetVersion("8.9", async () => {
      const error = await assertRaises(() => r().himportPrepare("fs", ["f1", "f1"]));
      expect(error.message).toMatch(/duplicate field/);
    }));

  it("himport set wrongtype error", () =>
    t.targetVersion("8.9", async () => {
      await r().set("string-key", "value");
      await r().himportPrepare("fs", ["f1"]);

      const error = await assertRaises(() => r().himportSet("string-key", "fs", ["v"]));
      expect(error.message).toMatch(/WRONGTYPE/);
      expect(await r().get("string-key")).toBe("value");
    }));

  it("himport prepare with empty fields raises argument error", async () => {
    await expect(r().himportPrepare("fs")).rejects.toThrow(ArgumentError);
    await expect(r().himportPrepare("fs", [])).rejects.toThrow(ArgumentError);
  });

  it("himport set with empty values raises argument error", async () => {
    await expect(r().himportSet("k1", "fs")).rejects.toThrow(ArgumentError);
    await expect(r().himportSet("k1", "fs", [])).rejects.toThrow(ArgumentError);
  });
}

export async function assertRaises(block: () => Promise<unknown>): Promise<CommandError> {
  const error = await block().then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(CommandError);
  return error as CommandError;
}
