import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Dir } from "../lib/dir.js";
import { Encoding } from "../lib/encoding.js";
import { File } from "../lib/file.js";
import { Process } from "../lib/process.js";
import { PStore } from "../lib/pstore.js";
import { Queue } from "../lib/queue.js";
import { rbFSleep, Thread } from "../lib/thread.js";

describe("PStoreTest", () => {
  let pstoreFile: string;
  let pstore: PStore;

  const secondFile = () => File.join(Dir.tmpdir(), `pstore.tmp2.${Process.pid}`);
  const unlink = (file: string) => File.deleteAsync(file).catch(() => null);
  const clearStore = () =>
    pstore.transaction(() => {
      for (const key of pstore.keys()) pstore.delete(key);
    });

  beforeEach(async () => {
    pstoreFile = File.join(Dir.tmpdir(), `pstore.tmp.${Process.pid}`);
    pstore = await PStore.new(pstoreFile);
  });

  afterEach(async () => {
    await unlink(pstoreFile);
  });

  it("opening new file in readonly mode should result in empty values", async () => {
    await pstore.transaction(true, () => {
      expect(pstore.get(":foo")).toBeNull();
      expect(pstore.get(":bar")).toBeNull();
    });
  });

  it("opening new file in readwrite mode should result in empty values", async () => {
    await pstore.transaction(() => {
      expect(pstore.get(":foo")).toBeNull();
      expect(pstore.get(":bar")).toBeNull();
    });
  });

  it("data should be loaded correctly when in readonly mode", async () => {
    await pstore.transaction(() => {
      pstore.set(":foo", "bar");
    });
    await pstore.transaction(true, () => {
      expect(pstore.get(":foo")).toBe("bar");
    });
  });

  it("data should be loaded correctly when in readwrite mode", async () => {
    await pstore.transaction(() => {
      pstore.set(":foo", "bar");
    });
    await pstore.transaction(() => {
      expect(pstore.get(":foo")).toBe("bar");
    });
  });

  it("changes after commit are discarded", async () => {
    await pstore.transaction(() => {
      pstore.set(":foo", "bar");
      pstore.commit();
      pstore.set(":foo", "baz");
    });
    await pstore.transaction(true, () => {
      expect(pstore.get(":foo")).toBe("bar");
    });
  });

  it("changes are not written on abort", async () => {
    await pstore.transaction(() => {
      pstore.set(":foo", "bar");
      pstore.abort();
    });
    await pstore.transaction(true, () => {
      expect(pstore.get(":foo")).toBeNull();
    });
  });

  it("data should be stored correctly when in ultra safe mode", async () => {
    pstore.ultraSafe = true;
    await pstore.transaction(() => {
      pstore.set(":foo", "bar");
    });
    await pstore.transaction(true, () => {
      expect(pstore.get(":foo")).toBe("bar");
    });
  });

  it("writing inside readonly transaction raises error", async () => {
    await expect(
      pstore.transaction(true, () => {
        pstore.set(":foo", "bar");
      }),
    ).rejects.toThrow(PStore.Error);
  });

  it("thread safe", async () => {
    const q1 = new Queue<boolean>();
    const nested = async () => {
      const th = new Thread(() =>
        pstore.transaction(async () => {
          pstore.set(":foo", "bar");
          q1.push(true);
          await rbFSleep();
        }),
      );
      try {
        await q1.pop();
        await pstore.transaction(() => {});
      } finally {
        th.kill();
        await th.join();
      }
    };
    await expect(nested()).rejects.toThrow(PStore.Error);

    const q2 = new Queue<boolean>();
    try {
      const pstore = await PStore.new(secondFile(), true);
      const th = new Thread(() =>
        pstore.transaction(async () => {
          pstore.set(":foo", "bar");
          q1.push(true);
          await q2.pop();
          await rbFSleep(0.1);
        }),
      );
      try {
        await q1.pop();
        q2.push(true);
        expect(await pstore.transaction(() => pstore.get(":foo"))).toBe("bar");
      } finally {
        await th.join();
      }
    } finally {
      await unlink(secondFile());
    }
  });

  it("nested transaction raises error", async () => {
    try {
      await expect(pstore.transaction(() => pstore.transaction(() => {}))).rejects.toThrow(
        PStore.Error,
      );
      const second = await PStore.new(secondFile(), true);
      await expect(second.transaction(() => second.transaction(() => {}))).rejects.toThrow(
        PStore.Error,
      );
    } finally {
      await unlink(secondFile());
    }
  });

  it("pstore files are accessed as binary files", async () => {
    const bug5311 = "[ruby-core:39503]";
    const n = 128;
    const { defaultExternal, defaultInternal } = Encoding;
    try {
      Encoding.defaultExternal = Encoding.defaultInternal = Encoding.UTF_8;
      const store = await PStore.new(pstoreFile);
      for (let i = 1; i <= n; i += 1) {
        await store.transaction(() => store.set(`Key${i}`, `value ${i}`));
      }
      await store.transaction(() => store.set("Bug5311", bug5311));
      expect(await store.transaction(() => store.get("Bug5311"))).toBe(bug5311);
    } finally {
      Encoding.defaultExternal = defaultExternal;
      Encoding.defaultInternal = defaultInternal;
    }
    expect(await pstore.transaction(() => pstore.get("Bug5311"))).toBe(bug5311);
  });

  it("key p", async () => {
    for (const method of ["isKey", "isRoot"] as const) {
      await clearStore();
      await pstore.transaction(() => {
        pstore.set(":foo", 0);
        expect(pstore[method](":foo")).toBe(true);
        expect(pstore[method](":bar")).toBe(false);
      });
    }
  });

  it("keys", async () => {
    for (const method of ["keys", "roots"] as const) {
      await clearStore();
      await pstore.transaction(() => {
        expect(pstore[method]()).toEqual([]);
      });
      await pstore.transaction(() => {
        pstore.set(":foo", 0);
        expect(pstore[method]()).toEqual([":foo"]);
      });
    }
  });
});
