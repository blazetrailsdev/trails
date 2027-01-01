import { Duration } from "../../../lib/duration.js";
import { travelTo } from "../../../lib/testing/time-helpers.js";
import { expect, it } from "vitest";
import { Entry } from "../../../lib/cache/entry.js";
import { coder } from "../../../lib/cache/marshal-coder.js";
import type { Store } from "../../../lib/cache/store.js";
import type { CacheOptions } from "../../../lib/cache/index.js";
import { assertSame } from "../../../lib/testing/assertions.js";

class SpyCoder {
  dumpedEntries: Entry[] = [];
  loadedEntries: Entry[] = [];
  dumpCompressedEntries: Entry[] = [];

  dump(entry: Entry): string {
    this.dumpedEntries.push(entry);
    return coder.dump(entry.pack());
  }

  load(payload: string): Entry {
    const entry = Entry.unpack(coder.load(payload) as unknown[]);
    this.loadedEntries.push(entry);
    return entry;
  }

  dumpCompressed(entry: Entry, threshold: number): string {
    if (threshold === 0) {
      this.dumpCompressedEntries.push(entry);
      return coder.dump(entry.pack());
    } else {
      return this.dump(entry);
    }
  }
}

function serializeEntry(store: Store, entry: Entry): unknown {
  return (store as unknown as { serializeEntry(entry: Entry): unknown }).serializeEntry(entry);
}

/** @internal */
export interface CacheStoreCoderBehaviorHost {
  lookupStore(options?: CacheOptions): Store;
}

export function cacheStoreCoderBehavior(host: CacheStoreCoderBehaviorHost): void {
  it("coder receive the entry on write", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.write("foo", "bar");
    expect(coder.dumpedEntries.length).toBe(1);
    const entry = coder.dumpedEntries[0];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("bar");
  });

  it("coder receive the entry on read", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.write("foo", "bar");
    await store.read("foo");
    expect(coder.loadedEntries.length).toBe(1);
    const entry = coder.loadedEntries[0];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("bar");
  });

  it("coder receive the entry on read multi", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.writeMulti({ foo: "bar", egg: "spam" });
    await store.readMulti("foo", "egg");
    expect(coder.loadedEntries.length).toBe(2);
    let entry = coder.loadedEntries[0];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("bar");

    entry = coder.loadedEntries[1];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("spam");
  });

  it("coder receive the entry on write multi", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.writeMulti({ foo: "bar", egg: "spam" });
    expect(coder.dumpedEntries.length).toBe(2);
    let entry = coder.dumpedEntries[0];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("bar");

    entry = coder.dumpedEntries[1];
    expect(entry).toBeInstanceOf(Entry);
    expect(entry.value).toBe("spam");
  });

  it("coder does not receive the entry on read miss", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.read("foo");
    expect(coder.loadedEntries.length).toBe(0);
  });

  it("nil coder bypasses serialization", async () => {
    const store = host.lookupStore({ coder: null });
    const entry = new Entry("value");
    assertSame(entry, serializeEntry(store, entry));
  });

  it("coder is used during handle expired entry when expired", async () => {
    const coder = new SpyCoder();
    const store = host.lookupStore({ coder });
    await store.write("foo", "bar", { expiresIn: Duration.seconds(1) });
    expect(coder.loadedEntries.length).toBe(0);
    expect(coder.dumpedEntries.length).toBe(1);

    await travelTo(Duration.seconds(2).fromNow(), {}, async () => {
      const val = await store.fetch(
        "foo",
        { raceConditionTtl: 5, compress: true, compressThreshold: 0 },
        () => "baz",
      );
      expect(val).toBe("baz");
      expect(coder.loadedEntries.length).toBe(1);
      expect(coder.loadedEntries[0].value).toBe("bar");
      expect(coder.dumpedEntries.length).toBe(1);
      expect(coder.dumpCompressedEntries.length).toBe(2);
      expect(coder.dumpCompressedEntries[0].value).toBe("bar");
      expect(coder.dumpCompressedEntries[coder.dumpCompressedEntries.length - 1].value).toBe("baz");
    });
  });
}
