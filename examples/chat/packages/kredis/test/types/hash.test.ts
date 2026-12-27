import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { Hash } from "../../lib/types/hash.js";
import "../test-helper.js";

describe("HashTest", () => {
  let hash: Hash;

  beforeEach(async () => {
    hash = await Kredis.hash("myhash");
  });

  it("[] reading", async () => {
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.get("key2")).toEqual("value2");
    expect(await hash.get("key3")).toEqual("value3");
    expect(await hash.get("key")).toBeNull();
  });

  it("[]= assigment", async () => {
    await hash.set("key", "value");
    await hash.set("key2", "value2");
    expect(await hash.toH()).toEqualRuby({ key: "value", key2: "value2" });
  });

  it("update", async () => {
    await hash.update({ key: "value" });
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.toH()).toEqualRuby({ key: "value", key2: "value2", key3: "value3" });
  });

  it("values_at", async () => {
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.valuesAt("key2", "key3")).toEqual(["value2", "value3"]);
  });

  it("delete", async () => {
    await hash.update({ key: "value" });
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.toH()).toEqualRuby({ key: "value", key2: "value2", key3: "value3" });

    await hash.delete("key");
    expect(await hash.toH()).toEqualRuby({ key2: "value2", key3: "value3" });

    await hash.delete("key2", "key3");
    expect(await hash.toH()).toEqualRuby({});
  });

  it("entries", async () => {
    await hash.update({ key: "value" });
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.entries()).toEqualRuby({ key: "value", key2: "value2", key3: "value3" });
    expect(await hash.entries()).toEqualRuby(await hash.toH());
  });

  it("keys", async () => {
    await hash.update({ key: "value" });
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.keys()).toEqual(["key", "key2", "key3"]);
  });

  it("values", async () => {
    await hash.update({ key: "value" });
    await hash.update({ key2: "value2", key3: "value3" });
    expect(await hash.values()).toEqual(["value", "value2", "value3"]);
  });

  it("typed as integer", async () => {
    hash = await Kredis.hash("myhash", { typed: "integer" });
    await hash.update({ space_invaders: 100, pong: 42 });

    expect(await hash.keys()).toEqual(["space_invaders", "pong"]);
    expect(await hash.values()).toEqual([100, 42]);
    expect(await hash.get("space_invaders")).toEqual(100);
    expect(await hash.get("pong")).toEqual(42);
    expect(await hash.toH()).toEqualRuby({ space_invaders: 100, pong: 42 });
  });

  it("remove", async () => {
    await hash.update({ key2: "value2" });
    expect(await hash.get("key2")).toEqual("value2");
    await hash.remove();
    expect(await hash.toH()).toEqualRuby({});
  });

  it("clear", async () => {
    await hash.update({ key2: "value2" });
    expect(await hash.get("key2")).toEqual("value2");
    await hash.clear();
    expect(await hash.toH()).toEqualRuby({});
  });

  it("exists?", async () => {
    expect(await hash.isExists()).toBeFalsy();

    await hash.set("key", "value");
    expect(await hash.isExists()).toBeTruthy();
  });

  it("default value", async () => {
    hash = await Kredis.hash("myhash", {
      typed: "integer",
      default: { space_invaders: "100", pong: "42" },
    });
    expect(await hash.toH()).toEqualRuby({ space_invaders: 100, pong: 42 });
    expect(await hash.keys()).toEqual(["space_invaders", "pong"]);
    expect(await hash.values()).toEqual([100, 42]);
    expect(await hash.get("space_invaders")).toEqual(100);
    expect(await hash.valuesAt("space_invaders", "pong")).toEqual([100, 42]);
  });

  it("update with default", async () => {
    hash = await Kredis.hash("myhash", {
      typed: "integer",
      default: { space_invaders: "100", pong: "42" },
    });
    await hash.update({ ping: "54" });
    expect(await hash.keys()).toEqual(["space_invaders", "pong", "ping"]);
  });

  it("[]= with default", async () => {
    hash = await Kredis.hash("myhash", {
      typed: "integer",
      default: { space_invaders: "100", pong: "42" },
    });
    await hash.set("ping", "54");
    expect(await hash.keys()).toEqual(["space_invaders", "pong", "ping"]);
  });

  it("delete with default", async () => {
    hash = await Kredis.hash("myhash", {
      typed: "integer",
      default: { space_invaders: "100", pong: "42" },
    });
    await hash.delete("pong");
    expect(await hash.keys()).toEqual(["space_invaders"]);
  });

  it("default via proc", async () => {
    hash = await Kredis.hash("myhash", {
      typed: "integer",
      default: () => ({ space_invaders: "100", pong: "42" }),
    });
    expect(await hash.toH()).toEqualRuby({ space_invaders: 100, pong: 42 });
  });

  it("handles nil values gracefully", async () => {
    await hash.update({ key: null, key2: "value2" });
    expect(await hash.get("key")).toBeNull();
    expect(await hash.get("key2")).toEqual("value2");
  });
});
