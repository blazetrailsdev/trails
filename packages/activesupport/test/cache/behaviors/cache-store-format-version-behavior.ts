import { expect, it } from "vitest";
import { uniq } from "@blazetrails/ruby-compat/array";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbStrStartWith } from "@blazetrails/ruby-compat/string/sub";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { Entry } from "../../../lib/cache/entry.js";
import "../../../lib/cache.js";
import { ActiveSupport } from "../../../lib/namespaces.js";
import { with as with_ } from "../../../lib/core-ext/object/with.js";
import type { Store } from "../../../lib/cache/store.js";
import type { CacheOptions } from "../../../lib/cache/index.js";

/** @internal */
export interface CacheStoreFormatVersionBehaviorHost {
  lookupStore(options?: CacheOptions): Store;
}

const FORMAT_VERSION_SIGNATURES = new Map<number, [Uint8Array, Uint8Array]>([
  [7.0, [Uint8Array.of(0x00, 0x04, 0x08, 0x5b), Uint8Array.of(0x01, 0x78)]],
  [7.1, [Uint8Array.of(0x00, 0x11, 0x01), Uint8Array.of(0x00, 0x11, 0x81)]],
]);

const FORMAT_VERSIONS = [...FORMAT_VERSION_SIGNATURES.keys()];

function serializeEntry(store: Store, entry: Entry, options?: CacheOptions): unknown {
  return (
    store as unknown as { serializeEntry(entry: Entry, options?: CacheOptions): unknown }
  ).serializeEntry(entry, options);
}

class CacheStoreFormatVersionBehaviorTest {
  static RemovedConstant?: new () => object;
}
constSet(TopLevel, "CacheStoreFormatVersionBehaviorTest", CacheStoreFormatVersionBehaviorTest);

export function cacheStoreFormatVersionBehavior(host: CacheStoreFormatVersionBehaviorHost): void {
  const { lookupStore } = host;

  it("format version affects default coder", () => {
    const coders = FORMAT_VERSIONS.map((formatVersion) =>
      withFormat(formatVersion, () => (lookupStore() as unknown as { coder: unknown }).coder),
    );

    expect(coders).toEqual(uniq(coders));
  });

  it("invalid format version raises", () => {
    withFormat(0, () => {
      expect(() => lookupStore()).toThrow();
    });
  });

  for (const [
    formatVersion,
    [uncompressedSignature, compressedSignature],
  ] of FORMAT_VERSION_SIGNATURES) {
    it(`format version ${formatVersion.toFixed(1)} uses correct signature for uncompressed entries`, () => {
      const serialized = withFormat(formatVersion, () =>
        serializeEntry(lookupStore(), new Entry(Array(100).fill("value"))),
      );

      if (serialized instanceof Uint8Array || typeof serialized === "string") {
        expect(rbStrStartWith(serialized, uncompressedSignature)).toBeTruthy();
      }
    });

    it(`format version ${formatVersion.toFixed(1)} uses correct signature for compressed entries`, () => {
      const serialized = withFormat(formatVersion, () =>
        serializeEntry(lookupStore(), new Entry(Array(100).fill("value")), {
          compressThreshold: 1,
        }),
      );

      if (serialized instanceof Uint8Array || typeof serialized === "string") {
        expect(rbStrStartWith(serialized, compressedSignature)).toBeTruthy();
      }
    });

    it(`Marshal undefined class/module deserialization error with ${formatVersion.toFixed(1)} format`, async () => {
      const key = `marshal-${Math.random()}`;
      try {
        constSet(CacheStoreFormatVersionBehaviorTest, "RemovedConstant", class RemovedConstant {});
        const store = withFormat(formatVersion, () => lookupStore());
        await store.write(key, new CacheStoreFormatVersionBehaviorTest.RemovedConstant!());
        expect(await store.read(key)).toBeInstanceOf(
          CacheStoreFormatVersionBehaviorTest.RemovedConstant,
        );

        rbModRemoveConst(CacheStoreFormatVersionBehaviorTest, "RemovedConstant");
        expect(await store.read(key)).toBeNull();
        expect(await store.isExist(key)).toBe(false);
      } finally {
        try {
          rbModRemoveConst(CacheStoreFormatVersionBehaviorTest, "RemovedConstant");
        } catch {}
      }
    });

    it(`Compressed Marshal undefined class/module deserialization error with ${formatVersion.toFixed(1)} format`, async () => {
      const key = `marshal-${Math.random()}`;
      try {
        constSet(CacheStoreFormatVersionBehaviorTest, "RemovedConstant", class RemovedConstant {});
        const store = withFormat(formatVersion, () => lookupStore());
        await store.write(key, new CacheStoreFormatVersionBehaviorTest.RemovedConstant!(), {
          compress: true,
          compressThreshold: 1,
        });
        expect(await store.read(key)).toBeInstanceOf(
          CacheStoreFormatVersionBehaviorTest.RemovedConstant,
        );

        rbModRemoveConst(CacheStoreFormatVersionBehaviorTest, "RemovedConstant");
        expect(await store.read(key)).toBeNull();
        expect(await store.readMulti(key)).toEqual(new Map());
        expect(await store.fetch(key, () => "new-value")).toBe("new-value");
      } finally {
        try {
          rbModRemoveConst(CacheStoreFormatVersionBehaviorTest, "RemovedConstant");
        } catch {}
      }
    });
  }

  for (const readVersion of FORMAT_VERSIONS) {
    for (const writeVersion of FORMAT_VERSIONS) {
      it(`format version ${readVersion.toFixed(1)} can read ${writeVersion.toFixed(1)} entries`, async () => {
        const key = crypto.randomUUID();

        const store = withFormat(writeVersion, () => lookupStore());
        await store.write(key, `value for ${key}`);

        const reader = withFormat(readVersion, () => lookupStore());
        expect(await reader.read(key)).toBe(`value for ${key}`);
      });

      it(`format version ${readVersion.toFixed(1)} can read ${writeVersion.toFixed(1)} entries with compression`, async () => {
        const key = crypto.randomUUID();

        const store = withFormat(writeVersion, () => lookupStore({ compressThreshold: 1 }));
        await store.write(key, key.repeat(10));

        const reader = withFormat(readVersion, () => lookupStore());
        expect(await reader.read(key)).toBe(key.repeat(10));
      });
    }
  }
}

function withFormat<T>(formatVersion: number, block: () => T): T {
  return with_(ActiveSupport.Cache, { formatVersion }, block);
}
