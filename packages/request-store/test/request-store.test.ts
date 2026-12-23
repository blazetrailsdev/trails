import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { RequestStore } from "../lib/request-store.js";

describe("RequestStoreTest", () => {
  beforeEach(() => {
    RequestStore.clearBang();
  });

  afterEach(() => {
    RequestStore.clearBang();
  });

  it("initial state", () => {
    Thread.current().set("request_store", null);
    expect({}).toEqual(RequestStore.store);
  });

  it("init with hash", () => {
    expect(RequestStore.store).toEqual({});
  });

  it("assign store", () => {
    const storeObj = { testKey: "test" };
    RequestStore.store = storeObj;
    expect(RequestStore.store.testKey).toEqual("test");
    expect(RequestStore.store).toEqual(storeObj);
  });

  it("clear", () => {
    RequestStore.store.foo = 1;
    RequestStore.clearBang();
    expect(RequestStore.store).toEqual({});
  });

  it("quacks like hash", () => {
    RequestStore.store.foo = 1;
    expect(RequestStore.store.foo).toEqual(1);
    expect(fetch(RequestStore.store, "foo")).toEqual(1);
  });

  it("read", () => {
    RequestStore.store.foo = 1;
    expect(RequestStore.read("foo")).toEqual(1);
    expect(RequestStore.get("foo")).toEqual(1);
  });

  it("write", () => {
    RequestStore.write("foo", 1);
    expect(RequestStore.store.foo).toEqual(1);
    RequestStore.set("foo", 2);
    expect(RequestStore.store.foo).toEqual(2);
  });

  it("fetch", () => {
    expect(RequestStore.fetch("foo", () => 1 + 1)).toEqual(2);
    expect(RequestStore.fetch("foo", () => 2 + 2)).toEqual(2);
  });

  it("delete", () => {
    expect(RequestStore.fetch("foo", () => 1 + 1)).toEqual(2);
    expect(RequestStore.delete("foo", () => 2 + 2)).toEqual(2);
    expect(RequestStore.delete("foo", () => 2 + 2)).toEqual(4);
  });

  it("delegates to thread", () => {
    RequestStore.store.foo = 1;
    expect((Thread.current().get("request_store") as Record<string, unknown>).foo).toEqual(1);
  });

  it("active state", () => {
    expect(RequestStore.isActive()).toEqual(false);

    RequestStore.beginBang();
    expect(RequestStore.isActive()).toEqual(true);

    RequestStore.endBang();
    expect(RequestStore.isActive()).toEqual(false);
  });
});
