import { rbDbl2num } from "@blazetrails/ruby-compat/numeric";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { DupCoder, MemoryStore } from "../../lib/cache/memory-store.js";
import { Entry } from "../../lib/cache/entry.js";
import { HashWithIndifferentAccess } from "../../lib/hash-with-indifferent-access.js";

describe("DupCoder", () => {
  it("deep-clones plain objects", async () => {
    const obj = { a: { b: 1 }, c: [2, 3] };
    const dup = DupCoder.load(DupCoder.dump(new Entry(obj))).value as typeof obj;
    expect(dup).toEqual(obj);
    expect(dup).not.toBe(obj);
    expect(dup.a).not.toBe(obj.a);
  });

  it("deep-clones arrays", async () => {
    const arr = [{ x: 1 }, { y: 2 }];
    const dup = DupCoder.load(DupCoder.dump(new Entry(arr))).value as typeof arr;
    expect(dup).toEqual(arr);
    expect(dup[0]).not.toBe(arr[0]);
  });

  it("returns primitives unchanged", async () => {
    for (const value of [42, true, null]) {
      const entry = new Entry(value);
      expect(DupCoder.dump(entry)).toBe(entry);
    }
  });

  it("preserves expiresAt and version", async () => {
    const entry = new Entry({ a: 1 }, { expiresAt: 1234, version: "v1" });
    const loaded = DupCoder.load(DupCoder.dump(entry));
    expect(loaded.expiresAt).toEqual(rbDbl2num(1234));
    expect(loaded.version).toBe("v1");
    expect(loaded.value).toEqual({ a: 1 });
  });

  it("round-trips a string without wrapping it", async () => {
    const entry = new Entry("hello");
    expect(DupCoder.load(DupCoder.dump(entry)).value).toBe("hello");
  });

  it("dumpCompressed compresses past the threshold", async () => {
    const entry = new Entry("a".repeat(2000));
    expect(DupCoder.dumpCompressed(entry, 1).isCompressed()).toBe(true);
    expect(DupCoder.dumpCompressed(entry, 1).value).toBe("a".repeat(2000));
    expect(DupCoder.dumpCompressed(entry, Infinity).isCompressed()).toBe(false);
  });

  it("load leaves a compressed entry alone", async () => {
    const compressed = DupCoder.dumpCompressed(new Entry("a".repeat(2000)), 1);
    expect(DupCoder.load(compressed)).toBe(compressed);
  });
});

describe("MemoryStore serialization", () => {
  it("routes writes through DupCoder so a stored value cannot alias the caller's", async () => {
    const store = new MemoryStore();
    const value = { a: { b: 1 } };
    await store.write("foo", value);
    value.a.b = 2;
    expect(await store.read("foo")).toEqual({ a: { b: 1 } });
  });

  it("compresses past the threshold when compress is set", async () => {
    const store = new MemoryStore({ compress: true, compressThreshold: 1 });
    const value = "a".repeat(2000);
    await store.write("foo", value);
    const data = (store as unknown as { data: Map<string, Entry> }).data;
    expect(data.get("foo")!.isCompressed()).toBe(true);
    expect(await store.read("foo")).toBe(value);
  });

  it("stores uncompressed by default", async () => {
    const store = new MemoryStore();
    await store.write("foo", "a".repeat(2000));
    const data = (store as unknown as { data: Map<string, Entry> }).data;
    expect(data.get("foo")!.isCompressed()).toBe(false);
  });
});

describe("MemoryStore with Ruby Symbols and Hashes", () => {
  const [a, b] = [Symbol.for("a"), Symbol.for("b")];
  const hash = () => new Hash<unknown, unknown>().set(a, [b]).set("a", ":b").set(1, { s: a });

  it.each([
    ["a bare Symbol", () => a],
    ["an Array", () => [a, "b", ":b"]],
    ["an object", () => ({ s: a, t: 1 })],
    ["a Hash", hash],
    ["a Hash in an Array", () => [hash(), null]],
    ["text that looks like a tag", () => ["~#s", "a"]],
  ])("reads back %s as it was written", async (_name, value) => {
    const store = new MemoryStore();
    await store.write("k", value());
    const read = await store.read("k");
    expect(rbInspect(read)).toBe(rbInspect(value()));
    expect(read).toEqual(value());
  });

  it("keeps the default value of a Hash", async () => {
    const store = new MemoryStore();
    await store.write("k", new Hash<unknown, unknown>(a));
    expect(((await store.read("k")) as Hash<unknown, unknown>).get("missing")).toBe(a);
  });

  it("reads back an indifferent hash as one", async () => {
    const store = new MemoryStore();
    await store.write("k", new HashWithIndifferentAccess({ x: { y: a } }));
    const read = (await store.read("k")) as HashWithIndifferentAccess<unknown>;
    expect(read).toBeInstanceOf(HashWithIndifferentAccess);
    expect((read.get(Symbol.for("x")) as HashWithIndifferentAccess<unknown>).get("y")).toBe(a);
  });

  it("keeps a whole expires_at a Float, as Entry#initialize does", () => {
    expect(new Entry("v", { expiresAt: 1234 }).expiresAt).toEqual(rbDbl2num(1234));
    expect(rbInspect(new Entry("v", { expiresAt: 1234 }).expiresAt)).toBe("1234.0");
  });
});
