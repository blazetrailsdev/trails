import { Thread } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { Redis } from "@blazetrails/redis";
import { CommandError } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises, LOW_TIMEOUT, type Generic } from "../helper.js";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import type { StreamEntry } from "@blazetrails/redis/commands/streams.js";
import { beforeEach, expect, it } from "vitest";

type Entries = Record<string, StreamEntry[]>;
type Info = Record<string, unknown>;
type PendingDetail = { entry_id: string; consumer: string; elapsed: number; count: number };

export function Streams(t: Generic<Redis>): void {
  const r = () => t.r;
  const MIN_REDIS_VERSION = "4.9.0";

  const ENTRY_ID_FORMAT = /\d+-\d+/;

  beforeEach(async () => {
    await t.omitVersion(MIN_REDIS_VERSION);
  });

  it("xinfo with stream subcommand", async () => {
    await r().xadd("s1", { f: "v1" });
    await r().xadd("s1", { f: "v2" });
    await r().xadd("s1", { f: "v3" });
    await r().xadd("s1", { f: "v4" });
    await r().xgroup("create", "s1", "g1", "$");

    const actual = (await r().xinfo("stream", "s1")) as Info;

    expect(actual["last-generated-id"]).toMatch(ENTRY_ID_FORMAT);
    expect(actual["length"]).toBe(4);
    expect(actual["groups"]).toBe(1);
    expect(Object.hasOwn(actual, "radix-tree-keys")).toBe(true);
    expect(Object.hasOwn(actual, "radix-tree-nodes")).toBe(true);
    expect(actual["first-entry"]).toBeInstanceOf(Array);
    expect(actual["last-entry"]).toBeInstanceOf(Array);
  });

  it("xinfo with groups subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");

    const actual = ((await r().xinfo("groups", "s1")) as Info[])[0];

    expect(actual["consumers"]).toBe(0);
    expect(actual["pending"]).toBe(0);
    expect(actual["name"]).toBe("g1");
    expect(actual["last-delivered-id"]).toMatch(ENTRY_ID_FORMAT);
  });

  it("xinfo with consumers subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");
    expect((await r().xinfo("consumers", "s1", "g1")) as Info[]).toEqual([]);
  });

  it("xinfo with invalid arguments", async () => {
    await expect(async () => {
      await r().xinfo("", "", "");
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xinfo(null!, null!, null);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xinfo("stream", null!);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xinfo("groups", null!);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xinfo("consumers", null!);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xinfo("consumers", "s1", null);
    }).rejects.toThrow(CommandError);
  });

  it("xsetid", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });

    expect(await r().xsetid("s1", "0-5")).toBe("OK");
    expect(((await r().xinfo("stream", "s1")) as Info)["last-generated-id"]).toBe("0-5");
  });

  it("xsetid with entriesadded and maxdeletedid options", () =>
    t.targetVersion("7.0.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });

      expect(await r().xsetid("s1", "0-5", { entriesadded: 10, maxdeletedid: "0-3" })).toBe("OK");

      const info = (await r().xinfo("stream", "s1")) as Info;
      expect(info["last-generated-id"]).toBe("0-5");
      expect(info["entries-added"]).toBe(10);
      expect(info["max-deleted-entry-id"]).toBe("0-3");
    }));

  it("xsetid with id smaller than the last entry", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-5" });

    await expect(async () => {
      await r().xsetid("s1", "0-1");
    }).rejects.toThrow(CommandError);
  });

  it("xadd with entry as splatted params", async () => {
    expect(await r().xadd("s1", { f1: "v1", f2: "v2" })).toMatch(ENTRY_ID_FORMAT);
  });

  it("xadd with entry as a hash literal", async () => {
    const entry = { f1: "v1", f2: "v2" };
    expect(await r().xadd("s1", entry)).toMatch(ENTRY_ID_FORMAT);
  });

  it("xadd with entry id option", async () => {
    const entryId = `${String(Date.now())}-14`;
    expect(await r().xadd("s1", { f1: "v1", f2: "v2" }, { id: entryId })).toEqual(entryId);
  });

  it("xadd with invalid entry id option", async () => {
    const entryId = "invalid-format-entry-id";
    await expect(async () => {
      await r().xadd("s1", { f1: "v1", f2: "v2" }, { id: entryId });
    }).rejects.toThrow(CommandError);
  });

  it("xadd with old entry id option", async () => {
    await r().xadd("s1", { f1: "v1", f2: "v2" }, { id: "0-1" });
    const errMsg =
      "ERR The ID specified in XADD is equal or smaller than the target stream top item";
    await expect(async () => {
      await r().xadd("s1", { f1: "v1", f2: "v2" }, { id: "0-0" });
    }, errMsg).rejects.toThrow(CommandError);
  });

  it("xadd with maxlen and approximate option", async () => {
    const actual = await r().xadd("s1", { f1: "v1", f2: "v2" }, { maxlen: 2, approximate: true });
    expect(actual).toMatch(ENTRY_ID_FORMAT);
  });

  it("xadd with minid and approximate option", async () => {
    await t.omitVersion("6.2.0");
    const actual = await r().xadd(
      "s1",
      { f1: "v1", f2: "v2" },
      { minid: "0-1", approximate: true },
    );
    expect(actual).toMatch(ENTRY_ID_FORMAT);
  });

  it("xadd with both maxlen and minid", async () => {
    await expect(async () => {
      await r().xadd("s1", { f1: "v1", f2: "v2" }, { maxlen: 2, minid: "0-1", approximate: true });
    }).rejects.toThrow(ArgumentError);
  });

  it("xadd with limit option", async () => {
    await t.omitVersion("6.2.0");

    const original = (
      (await r().config("get", "stream-node-max-entries")) as Record<string, string>
    )["stream-node-max-entries"];
    try {
      await r().config("set", "stream-node-max-entries", 1);

      await r().xadd("s1", { f: "v1" }, { id: "1-1" });
      await r().xadd("s1", { f: "v2" }, { id: "2-1" });
      await r().xadd("s1", { f: "v3" }, { id: "3-1" });

      const actual = await r().xadd("s1", { f: "v4" }, { maxlen: 1, approximate: true, limit: 2 });
      expect(actual).toMatch(ENTRY_ID_FORMAT);

      const error = await assertRaises(CommandError, async () => {
        await r().xadd("s1", { f: "v5" }, { maxlen: 1, limit: 2 });
      });
      expect(error.message).toContain(
        "ERR syntax error, LIMIT cannot be used without the special ~ option",
      );
    } finally {
      await r().config("set", "stream-node-max-entries", original);
    }
  });

  it("xadd with nomkstream option", async () => {
    await t.omitVersion("6.2.0");

    let actual = await r().xadd("s1", { f1: "v1", f2: "v2" }, { nomkstream: true });
    expect(actual).toBeNull();

    actual = await r().xadd("s1", { f1: "v1", f2: "v2" }, { nomkstream: false });
    expect(actual).toMatch(ENTRY_ID_FORMAT);
  });

  it("xadd with invalid arguments", async () => {
    await expect(async () => {
      await r().xadd(null!, {});
    }).rejects.toThrow(TypeError);
    await expect(async () => {
      await r().xadd("", {});
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xadd("s1", {});
    }).rejects.toThrow(CommandError);
  });

  it("xadd with idmp option", () =>
    t.targetVersion("8.6.0", async () => {
      const first = await r().xadd("s1", { f: "v1" }, { idmp: ["p1", "m1"] });
      expect(first).toMatch(ENTRY_ID_FORMAT);

      expect(await r().xadd("s1", { f: "v2" }, { idmp: ["p1", "m1"] })).toEqual(first);
      expect(await r().xadd("s1", { f: "v1" }, { idmp: ["p2", "m1"] })).not.toEqual(first);
      expect(await r().xlen("s1")).toBe(2);

      const info = (await r().xinfo("stream", "s1")) as Info;
      expect(info["iids-duplicates"]).toBe(1);
    }));

  it("xadd with idmpauto option", () =>
    t.targetVersion("8.6.0", async () => {
      const first = await r().xadd("s1", { f: "v1" }, { idmpauto: "p1" });
      expect(await r().xadd("s1", { f: "v1" }, { idmpauto: "p1" })).toEqual(first);
      expect(await r().xadd("s1", { f: "v2" }, { idmpauto: "p1" })).not.toEqual(first);
      expect(await r().xlen("s1")).toBe(2);
    }));

  it("xadd with idmp and trimming", () =>
    t.targetVersion("8.6.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      const actual = await r().xadd(
        "s1",
        { f: "v2" },
        { idmp: ["p1", "m1"], maxlen: 1, policy: "keepref", nomkstream: true },
      );
      expect(actual).toMatch(ENTRY_ID_FORMAT);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual([actual]);
    }));

  it("xadd with invalid idmp arguments", async () => {
    await expect(async () => {
      await r().xadd("s1", { f: "v1" }, { idmp: ["p1", "m1"], idmpauto: "p1" });
    }).rejects.toThrow(ArgumentError);
    await expect(async () => {
      await r().xadd("s1", { f: "v1" }, { idmp: "p1" as unknown as unknown[] });
    }).rejects.toThrow(ArgumentError);
  });

  it("xcfgset", () =>
    t.targetVersion("8.6.0", async () => {
      await r().xadd("s1", { f: "v1" });
      expect(await r().xcfgset("s1", { duration: 300 })).toBe("OK");
      expect(await r().xcfgset("s1", { maxsize: 10 })).toBe("OK");
      expect(await r().xcfgset("s1", { duration: 600, maxsize: 5 })).toBe("OK");

      await r().xadd("s1", { f: "v2" }, { idmp: ["p1", "m1"] });
      const info = (await r().xinfo("stream", "s1")) as Info;
      expect(info["idmp-duration"]).toBe(600);
      expect(info["idmp-maxsize"]).toBe(5);

      await expect(async () => {
        await r().xcfgset("s1");
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().xcfgset("missing", { duration: 1 });
      }).rejects.toThrow(CommandError);
    }));

  it("xadd with keepref policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      await r().xadd("s1", { f: "v2" }, { id: "0-2", maxlen: 1, policy: "keepref" });

      const pending = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1"]);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xadd with delref policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      await r().xadd("s1", { f: "v2" }, { id: "0-2", maxlen: 1, policy: "delref" });

      expect((await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[]).toEqual([]);
    }));

  it("xadd with acked policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      await r().xadd("s1", { f: "v2" }, { id: "0-2", maxlen: 1, policy: "acked" });

      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-1", "0-2"]);
    }));

  it("xadd with invalid policy", () =>
    t.targetVersion("8.2.0", async () => {
      await expect(async () => {
        await r().xadd("s1", { f: "v1" }, { policy: "bogus" });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xtrim", async () => {
    await r().xadd("s1", { f: "v1" });
    await r().xadd("s1", { f: "v2" });
    await r().xadd("s1", { f: "v3" });
    await r().xadd("s1", { f: "v4" });
    expect(await r().xtrim("s1", 2)).toBe(2);
  });

  it("xtrim with approximate option", async () => {
    await r().xadd("s1", { f: "v1" });
    await r().xadd("s1", { f: "v2" });
    await r().xadd("s1", { f: "v3" });
    await r().xadd("s1", { f: "v4" });
    expect(await r().xtrim("s1", 2, { approximate: true })).toBe(0);
  });

  it("xtrim with limit option", async () => {
    await t.omitVersion("6.2.0");

    const original = (
      (await r().config("get", "stream-node-max-entries")) as Record<string, string>
    )["stream-node-max-entries"];
    try {
      await r().config("set", "stream-node-max-entries", 1);

      await r().xadd("s1", { f: "v1" });
      await r().xadd("s1", { f: "v2" });
      await r().xadd("s1", { f: "v3" });
      await r().xadd("s1", { f: "v4" });

      expect(await r().xtrim("s1", 0, { approximate: true, limit: 1 })).toBe(1);
      const error = await assertRaises(CommandError, async () => {
        await r().xtrim("s1", 0, { limit: 1 });
      });
      expect(error.message).toContain(
        "ERR syntax error, LIMIT cannot be used without the special ~ option",
      );
    } finally {
      await r().config("set", "stream-node-max-entries", original);
    }
  });

  it("xtrim with maxlen strategy", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v1" }, { id: "0-2" });
    await r().xadd("s1", { f: "v1" }, { id: "1-0" });
    await r().xadd("s1", { f: "v1" }, { id: "1-1" });
    expect(await r().xtrim("s1", 2, { strategy: "MAXLEN" })).toBe(2);
  });

  it("xtrim with minid strategy", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v1" }, { id: "0-2" });
    await r().xadd("s1", { f: "v1" }, { id: "1-0" });
    await r().xadd("s1", { f: "v1" }, { id: "1-1" });
    expect(await r().xtrim("s1", "1-0", { strategy: "MINID" })).toBe(2);
  });

  it("xtrim with approximate minid strategy", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v1" }, { id: "0-2" });
    await r().xadd("s1", { f: "v1" }, { id: "1-0" });
    await r().xadd("s1", { f: "v1" }, { id: "1-1" });
    expect(await r().xtrim("s1", "1-0", { strategy: "MINID", approximate: true })).toBe(0);
  });

  it("xtrim with invalid strategy", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" });
    const error = await assertRaises(CommandError, async () => {
      await r().xtrim("s1", "1-0", { strategy: "" });
    });
    expect(error.message).toContain("ERR syntax error");
  });

  it("xtrim with keepref policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xtrim("s1", 1, { policy: "keepref" })).toBe(1);

      const pending = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1", "0-2"]);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xtrim with delref policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xtrim("s1", 1, { policy: "delref" })).toBe(1);

      const pending = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-2"]);
    }));

  it("xtrim with acked policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xtrim("s1", 1, { policy: "acked" })).toBe(0);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-1", "0-2"]);
    }));

  it("xtrim with invalid policy", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "v1" });
      await expect(async () => {
        await r().xtrim("s1", 1, { policy: "bogus" });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xtrim with not existed stream", async () => {
    expect(await r().xtrim("not-existed-stream", 2)).toBe(0);
  });

  it("xtrim with invalid arguments", async () => {
    if ((await t.version()).greaterThanOrEqual("6.2")) {
      await expect(async () => {
        await r().xtrim("", "");
      }).rejects.toThrow(CommandError);
      expect(await r().xtrim("s1", 0)).toBe(0);
      await expect(async () => {
        await r().xtrim("s1", -1, { approximate: true });
      }).rejects.toThrow(CommandError);
    } else {
      expect(await r().xtrim("", "")).toBe(0);
      expect(await r().xtrim("s1", 0)).toBe(0);
      expect(await r().xtrim("s1", -1, { approximate: true })).toBe(0);
    }
  });

  it("xdel with splatted entry ids", async () => {
    await r().xadd("s1", { f: "1" }, { id: "0-1" });
    await r().xadd("s1", { f: "2" }, { id: "0-2" });
    expect(await r().xdel("s1", "0-1", "0-2", "0-3")).toBe(2);
  });

  it("xdel with arrayed entry ids", async () => {
    await r().xadd("s1", { f: "1" }, { id: "0-1" });
    expect(await r().xdel("s1", ["0-1", "0-2"])).toBe(1);
  });

  it("xdel with invalid entry ids", async () => {
    expect(await r().xdel("s1", "invalid_format")).toBe(0);
  });

  it("xdel with invalid arguments", async () => {
    await expect(async () => {
      await r().xdel(null!, null!);
    }).rejects.toThrow(TypeError);
    await expect(async () => {
      await r().xdel(null!, [null]);
    }).rejects.toThrow(TypeError);
    expect(await r().xdel("", "")).toBe(0);
    expect(await r().xdel("", [""])).toBe(0);
    await expect(async () => {
      await r().xdel("s1", []);
    }).rejects.toThrow(CommandError);
  });

  it("xdelex with splatted entry ids", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xadd("s1", { f: "2" }, { id: "0-2" });

      expect(await r().xdelex("s1", "0-1", "0-2", "0-3")).toEqual([1, 1, -1]);
    }));

  it("xdelex with arrayed entry ids", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });

      expect(await r().xdelex("s1", ["0-1", "0-2"])).toEqual([1, -1]);
    }));

  it("xdelex on a missing key", () =>
    t.targetVersion("8.2.0", async () => {
      expect(await r().xdelex("s1", "0-1", "0-2")).toEqual([-1, -1]);
    }));

  it("xdelex defaults to keepref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xdelex("s1", "0-1")).toEqual([1]);

      const pending = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1"]);
    }));

  it("xdelex with keepref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xdelex("s1", "0-1", { keepref: true })).toEqual([1]);

      const pending = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1"]);
    }));

  it("xdelex with delref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xdelex("s1", "0-1", { delref: true })).toEqual([1]);

      expect((await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[]).toEqual([]);
    }));

  it("xdelex with acked", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xadd("s1", { f: "2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xack("s1", "g1", "0-1");

      expect(await r().xdelex("s1", "0-1", "0-2", { acked: true })).toEqual([1, 2]);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xdelex with incompatible options", () =>
    t.targetVersion("8.2.0", async () => {
      await expect(async () => {
        await r().xdelex("s1", "0-1", { keepref: true, delref: true });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().xdelex("s1", "0-1", { delref: true, acked: true });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xdelex with invalid arguments", () =>
    t.targetVersion("8.2.0", async () => {
      await expect(async () => {
        await r().xdelex("s1", []);
      }).rejects.toThrow(CommandError);
    }));

  it("xrange", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });

    const actual = await r().xrange("s1");

    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual([
      "v1",
      "v2",
      "v3",
    ]);
  });

  it("xrange with start option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrange("s1", "0-2");

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
  });

  it("xrange with end option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrange("s1", "-", "0-2");
    expect(actual.map((e) => e[0])).toEqual(["0-1", "0-2"]);
  });

  it("xrange with start and end options", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrange("s1", "0-2", "0-2");

    expect(actual.map((e) => e[0])).toEqual(["0-2"]);
  });

  it("xrange with incomplete entry id options", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "1-1" });
    await r().xadd("s1", { f: "v" }, { id: "2-1" });

    const actual = await r().xrange("s1", "0", "1");

    expect(actual.length).toBe(2);
    expect(actual.map((e) => e[0])).toEqual(["0-1", "1-1"]);
  });

  it("xrange with count option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrange("s1", { count: 2 });

    expect(actual.map((e) => e[0])).toEqual(["0-1", "0-2"]);
  });

  it("xrange with exclusive range options", () =>
    t.targetVersion("6.2", async () => {
      await r().xadd("s1", { f: "v" }, { id: "0-1" });
      await r().xadd("s1", { f: "v" }, { id: "0-2" });
      await r().xadd("s1", { f: "v" }, { id: "0-3" });

      const actual = await r().xrange("s1", "(0-1", "(0-3");

      expect(actual.map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xrange with not existed stream key", async () => {
    expect(await r().xrange("not-existed")).toEqual([]);
  });

  it("xrange with invalid entry id options", async () => {
    await expect(async () => {
      await r().xrange("s1", "invalid", "invalid");
    }).rejects.toThrow(CommandError);
  });

  it("xrange with invalid arguments", async () => {
    await expect(async () => {
      await r().xrange(null!);
    }).rejects.toThrow(TypeError);
    expect(await r().xrange("")).toEqual([]);
  });

  it("xrevrange", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });

    const actual = await r().xrevrange("s1");

    expect(actual.map((e) => e[0])).toEqual(["0-3", "0-2", "0-1"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual([
      "v3",
      "v2",
      "v1",
    ]);
  });

  it("xrevrange with start option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrevrange("s1", "+", "0-2");

    expect(actual.map((e) => e[0])).toEqual(["0-3", "0-2"]);
  });

  it("xrevrange with end option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrevrange("s1", "0-2");

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-1"]);
  });

  it("xrevrange with start and end options", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrevrange("s1", "0-2", "0-2");

    expect(actual.map((e) => e[0])).toEqual(["0-2"]);
  });

  it("xrevrange with incomplete entry id options", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "1-1" });
    await r().xadd("s1", { f: "v" }, { id: "2-1" });

    const actual = await r().xrevrange("s1", "1", "0");

    expect(actual.length).toBe(2);
    expect(actual[0][0]).toBe("1-1");
  });

  it("xrevrange with count option", async () => {
    await r().xadd("s1", { f: "v" }, { id: "0-1" });
    await r().xadd("s1", { f: "v" }, { id: "0-2" });
    await r().xadd("s1", { f: "v" }, { id: "0-3" });

    const actual = await r().xrevrange("s1", { count: 2 });

    expect(actual.length).toBe(2);
    expect(actual[0][0]).toBe("0-3");
  });

  it("xrevrange with exclusive range options", () =>
    t.targetVersion("6.2", async () => {
      await r().xadd("s1", { f: "v" }, { id: "0-1" });
      await r().xadd("s1", { f: "v" }, { id: "0-2" });
      await r().xadd("s1", { f: "v" }, { id: "0-3" });

      const actual = await r().xrevrange("s1", "(0-3", "(0-1");

      expect(actual.map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xrevrange with not existed stream key", async () => {
    expect(await r().xrevrange("not-existed")).toEqual([]);
  });

  it("xrevrange with invalid entry id options", async () => {
    await expect(async () => {
      await r().xrevrange("s1", "invalid", "invalid");
    }).rejects.toThrow(CommandError);
  });

  it("xrevrange with invalid arguments", async () => {
    await expect(async () => {
      await r().xrevrange(null!);
    }).rejects.toThrow(TypeError);
    expect(await r().xrevrange("")).toEqual([]);
  });

  it("xlen", async () => {
    await r().xadd("s1", { f: "v1" });
    await r().xadd("s1", { f: "v2" });
    expect(await r().xlen("s1")).toBe(2);
  });

  it("xlen with not existed key", async () => {
    expect(await r().xlen("not-existed")).toBe(0);
  });

  it("xlen with invalid key", async () => {
    await expect(async () => {
      await r().xlen(null!);
    }).rejects.toThrow(TypeError);
    expect(await r().xlen("")).toBe(0);
  });

  it("xread with a key", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });

    const actual = await r().xread("s1", 0);

    expect(actual["s1"].map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual([
      "v1",
      "v2",
    ]);
  });

  it("xread with multiple keys", async () => {
    await r().xadd("s1", { f: "v01" }, { id: "0-1" });
    await r().xadd("s1", { f: "v02" }, { id: "0-2" });
    await r().xadd("s2", { f: "v11" }, { id: "1-1" });
    await r().xadd("s2", { f: "v12" }, { id: "1-2" });

    const actual = await r().xread(["s1", "s2"], ["0-1", "1-1"]);

    expect(actual["s1"].length).toBe(1);
    expect(actual["s2"].length).toBe(1);
    expect((actual["s1"][0].at(-1) as Record<string, string>)["f"]).toBe("v02");
    expect((actual["s2"][0].at(-1) as Record<string, string>)["f"]).toBe("v12");
  });

  it("xread with count option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });

    const actual = await r().xread("s1", 0, { count: 1 });

    expect(actual["s1"].length).toBe(1);
  });

  it("xread with max count option", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("{s}1", { f: "v01" }, { id: "0-1" });
      await r().xadd("{s}1", { f: "v02" }, { id: "0-2" });
      await r().xadd("{s}2", { f: "v11" }, { id: "1-1" });
      await r().xadd("{s}2", { f: "v12" }, { id: "1-2" });

      const actual = await r().xread(["{s}1", "{s}2"], ["0", "0"], { maxCount: 3 });

      expect(actual["{s}1"].length).toBe(2);
      expect(actual["{s}2"].length).toBe(1);
      expect((actual["{s}2"][0].at(-1) as Record<string, string>)["f"]).toBe("v11");
    }));

  it("xread with count and max count options", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("{s}1", { f: "v01" }, { id: "0-1" });
      await r().xadd("{s}1", { f: "v02" }, { id: "0-2" });
      await r().xadd("{s}1", { f: "v03" }, { id: "0-3" });
      await r().xadd("{s}2", { f: "v11" }, { id: "1-1" });
      await r().xadd("{s}2", { f: "v12" }, { id: "1-2" });

      const actual = await r().xread(["{s}1", "{s}2"], ["0", "0"], { count: 2, maxCount: 3 });

      expect(actual["{s}1"].length).toBe(2);
      expect(actual["{s}2"].length).toBe(1);
    }));

  it("xread with max size option", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("{s}1", { f: "v01" }, { id: "0-1" });
      await r().xadd("{s}1", { f: "v02" }, { id: "0-2" });
      await r().xadd("{s}2", { f: "v11" }, { id: "1-1" });

      const capped = await r().xread(["{s}1", "{s}2"], ["0", "0"], { maxSize: 1 });

      expect(capped["{s}1"].length).toBe(1);
      expect((capped["{s}1"][0].at(-1) as Record<string, string>)["f"]).toBe("v01");
      expect(Object.hasOwn(capped, "{s}2")).toBeFalsy();

      const uncapped = await r().xread(["{s}1", "{s}2"], ["0", "0"], { maxSize: 1_048_576 });

      expect(uncapped["{s}1"].length).toBe(2);
      expect(uncapped["{s}2"].length).toBe(1);
    }));

  it("xread with max count and block options", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });

      const actual = await r().xread("s1", 0, { maxCount: 1, block: LOW_TIMEOUT * 1000 });

      expect(actual["s1"].length).toBe(1);

      const empty = await r().xread("s1", "$", { maxCount: 1, block: LOW_TIMEOUT * 1000 });

      expect(empty).toEqual({});
    }));

  it("xread with invalid max count and max size", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });

      await expect(async () => {
        await r().xread("s1", 0, { maxCount: 0 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xread("s1", 0, { maxSize: 0 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xread("s1", 0, { count: 2, maxCount: 1 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xread("s1", 0, { maxCount: "a" });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().xread("s1", 0, { maxSize: "a" });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xread with block option", async () => {
    const actual = await r().xread("s1", "$", { block: LOW_TIMEOUT * 1000 });
    expect(actual).toEqual({});
  });

  it("xread does not raise timeout error when the block option is zero msec", async () => {
    let prepared = false;
    let actual: Entries | null = null;
    const thread = new Thread(async () => {
      prepared = true;
      actual = await r().xread("s1", 0, { block: 0 });
    });
    while (!prepared) {
      await Thread.pass();
    }
    const redis2 = await t.init(await t._newClient());
    await redis2.xadd("s1", { f: "v1" }, { id: "0-1" });
    await thread.join(3);
    await redis2.close();

    expect(actual!["s1"].map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v1"]);
  });

  it("xread with invalid arguments", async () => {
    await expect(async () => {
      await r().xread(null!, null!);
    }).rejects.toThrow(TypeError);
    await expect(async () => {
      await r().xread("", "");
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xread([], []);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xread([""], [""]);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xread("s1", "0-0", { count: "a" as unknown as number });
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xread("s1", ["0-0", "0-0"]);
    }).rejects.toThrow(CommandError);
  });

  it("xgroup with create subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    expect(await r().xgroup("create", "s1", "g1", "$")).toBe("OK");
  });

  it("xgroup with create subcommand and mkstream option", async () => {
    const errMsg = `ERR The XGROUP subcommand requires the key to exist. Note that for CREATE you may want to use the MKSTREAM option to create an empty stream automatically.`;
    await expect(async () => {
      await r().xgroup("create", "s2", "g1", "$");
    }, errMsg).rejects.toThrow(CommandError);
    expect(await r().xgroup("create", "s2", "g1", "$", { mkstream: true })).toBe("OK");
  });

  it("xgroup with create subcommand and existed stream key", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");
    await expect(async () => {
      await r().xgroup("create", "s1", "g1", "$");
    }).rejects.toThrow(CommandError);
  });

  it("xgroup with setid subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");
    expect(await r().xgroup("setid", "s1", "g1", "0")).toBe("OK");
  });

  it("xgroup with create subcommand and entriesread option", () =>
    t.targetVersion("7.0.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xadd("s1", { f: "v3" }, { id: "0-3" });

      expect(await r().xgroup("create", "s1", "g1", "0-1", { entriesread: 1 })).toBe("OK");

      const group = ((await r().xinfo("groups", "s1")) as Info[])[0];
      expect(group["entries-read"]).toBe(1);
      expect(group["lag"]).toBe(2);
    }));

  it("xgroup with create subcommand and mkstream and entriesread options", () =>
    t.targetVersion("7.0.0", async () => {
      expect(await r().xgroup("create", "s2", "g1", "$", { mkstream: true, entriesread: 0 })).toBe(
        "OK",
      );
      expect(((await r().xinfo("groups", "s2")) as Info[])[0]["entries-read"]).toBe(0);
    }));

  it("xgroup with setid subcommand and entriesread option", () =>
    t.targetVersion("7.0.0", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xadd("s1", { f: "v3" }, { id: "0-3" });
      await r().xgroup("create", "s1", "g1", "$");

      expect(await r().xgroup("setid", "s1", "g1", "0-2", { entriesread: 2 })).toBe("OK");

      const group = ((await r().xinfo("groups", "s1")) as Info[])[0];
      expect(group["last-delivered-id"]).toBe("0-2");
      expect(group["entries-read"]).toBe(2);
      expect(group["lag"]).toBe(1);
    }));

  it("xgroup with destroy subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");
    expect(await r().xgroup("destroy", "s1", "g1")).toBe(1);
  });

  it("xgroup with delconsumer subcommand", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");
    expect(await r().xgroup("delconsumer", "s1", "g1", "c1")).toBe(0);
  });

  it("xgroup with invalid arguments", async () => {
    await expect(async () => {
      await r().xgroup(null!, null!, null!);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xgroup("", "", "");
    }).rejects.toThrow(CommandError);
  });

  it("xreadgroup with a key", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });

    const actual = await r().xreadgroup("g1", "c1", "s1", ">");

    expect(actual["s1"].length).toBe(2);
    expect((actual["s1"][0].at(-1) as Record<string, string>)["f"]).toBe("v2");
    expect((actual["s1"][1].at(-1) as Record<string, string>)["f"]).toBe("v3");
  });

  it("xreadgroup with multiple keys", async () => {
    await r().xadd("s1", { f: "v01" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s2", { f: "v11" }, { id: "1-1" });
    await r().xgroup("create", "s2", "g1", "$");
    await r().xadd("s1", { f: "v02" }, { id: "0-2" });
    await r().xadd("s2", { f: "v12" }, { id: "1-2" });

    const actual = await r().xreadgroup("g1", "c1", ["s1", "s2"], [">", ">"]);

    expect(actual["s1"].length).toBe(1);
    expect(actual["s2"].length).toBe(1);
    expect((actual["s1"][0].at(-1) as Record<string, string>)["f"]).toBe("v02");
    expect((actual["s2"][0].at(-1) as Record<string, string>)["f"]).toBe("v12");
  });

  it("xreadgroup with count option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });

    const actual = await r().xreadgroup("g1", "c1", "s1", ">", { count: 1 });

    expect(actual["s1"].length).toBe(1);
  });

  it("xreadgroup with noack option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });

    const actual = await r().xreadgroup("g1", "c1", "s1", ">", { noack: true });

    expect(actual["s1"].length).toBe(2);
  });

  it("xreadgroup with claim option", () =>
    t.targetVersion("8.4", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await rbFSleep(0.01);
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });

      const actual = await r().xreadgroup("g1", "c2", "s1", ">", { claim: 1 });

      const [claimed, fresh] = actual["s1"];
      expect(claimed.slice(0, 2)).toEqual(["0-1", { f: "v1" }]);
      expect(claimed[2]).toBeTypeOf("number");
      expect(claimed[2]).toBeGreaterThanOrEqual(1);
      expect(claimed[3]).toBe(1);
      expect(fresh).toEqual(["0-2", { f: "v2" }, 0, 0]);
      expect(
        ((await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[]).map(
          (e) => e["consumer"],
        ),
      ).toEqual(["c2", "c2"]);

      await expect(async () => {
        await r().xreadgroup("g1", "c1", "s1", ">", { claim: "a" });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xreadgroup with block option", async () => {
    await r().xadd("s1", { f: "v" });
    await r().xgroup("create", "s1", "g1", "$");

    const actual = await r().xreadgroup("g1", "c1", "s1", ">", { block: LOW_TIMEOUT * 1000 });

    expect(actual).toEqual({});
  });

  it("xreadgroup with max count option", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("{s}1", { f: "v01" }, { id: "0-1" });
      await r().xadd("{s}1", { f: "v02" }, { id: "0-2" });
      await r().xadd("{s}2", { f: "v11" }, { id: "1-1" });
      await r().xadd("{s}2", { f: "v12" }, { id: "1-2" });
      await r().xgroup("create", "{s}1", "g1", "0");
      await r().xgroup("create", "{s}2", "g1", "0");

      const actual = await r().xreadgroup("g1", "c1", ["{s}1", "{s}2"], [">", ">"], {
        maxCount: 3,
      });

      expect(actual["{s}1"].length).toBe(2);
      expect(actual["{s}2"].length).toBe(1);
      expect((actual["{s}2"][0].at(-1) as Record<string, string>)["f"]).toBe("v11");
    }));

  it("xreadgroup with max size option", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("{s}1", { f: "v01" }, { id: "0-1" });
      await r().xadd("{s}1", { f: "v02" }, { id: "0-2" });
      await r().xgroup("create", "{s}1", "g1", "0");

      const actual = await r().xreadgroup("g1", "c1", "{s}1", ">", { maxSize: 1 });

      expect(actual["{s}1"].length).toBe(1);
      expect((actual["{s}1"][0].at(-1) as Record<string, string>)["f"]).toBe("v01");
    }));

  it("xreadgroup with invalid max count and max size", () =>
    t.targetVersion("8.10", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");

      await expect(async () => {
        await r().xreadgroup("g1", "c1", "s1", ">", { maxCount: 0 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xreadgroup("g1", "c1", "s1", ">", { maxSize: 0 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xreadgroup("g1", "c1", "s1", ">", { count: 2, maxCount: 1 });
      }).rejects.toThrow(CommandError);
      await expect(async () => {
        await r().xreadgroup("g1", "c1", "s1", ">", { maxCount: "a" });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xreadgroup with invalid arguments", async () => {
    await expect(async () => {
      await r().xreadgroup(null!, null!, null!, null!);
    }).rejects.toThrow(TypeError);
    await expect(async () => {
      await r().xreadgroup("", "", "", "");
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xreadgroup("", "", [], []);
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xreadgroup("", "", [""], [""]);
    }).rejects.toThrow(CommandError);
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await expect(async () => {
      await r().xreadgroup("g1", "c1", "s1", ">", { count: "a" as unknown as number });
    }).rejects.toThrow(CommandError);
    await expect(async () => {
      await r().xreadgroup("g1", "c1", "s1", [">", ">"]);
    }).rejects.toThrow(CommandError);
  });

  it("xreadgroup a trimmed entry", async () => {
    await r().xgroup("create", "k1", "g1", "0", { mkstream: true });
    const entryId = await r().xadd("k1", { value: "v1" });

    expect(await r().xreadgroup("g1", "c1", "k1", ">")).toEqual({
      k1: [[entryId, { value: "v1" }]],
    });
    expect(await r().xreadgroup("g1", "c1", "k1", "0")).toEqual({
      k1: [[entryId, { value: "v1" }]],
    });
    await r().xtrim("k1", 0);

    expect(await r().xreadgroup("g1", "c1", "k1", "0")).toEqual({ k1: [[entryId, null]] });
  });

  it("xack with a entry id", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    expect(await r().xack("s1", "g1", "0-2")).toBe(1);
  });

  it("xack with splatted entry ids", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xadd("s1", { f: "v4" }, { id: "0-4" });
    await r().xadd("s1", { f: "v5" }, { id: "0-5" });
    expect(await r().xack("s1", "g1", "0-2", "0-3")).toBe(2);
  });

  it("xack with arrayed entry ids", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xadd("s1", { f: "v4" }, { id: "0-4" });
    await r().xadd("s1", { f: "v5" }, { id: "0-5" });
    expect(await r().xack("s1", "g1", ["0-2", "0-3"])).toBe(2);
  });

  it("xackdel with splatted entry ids", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xadd("s1", { f: "2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xackdel("s1", "g1", "0-1", "0-2", "0-3")).toEqual([1, 1, -1]);
    }));

  it("xackdel with arrayed entry ids", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xackdel("s1", "g1", ["0-1", "0-2"])).toEqual([1, -1]);
    }));

  it("xackdel on a missing key", () =>
    t.targetVersion("8.2.0", async () => {
      expect(await r().xackdel("s1", "g1", "0-1", "0-2")).toEqual([-1, -1]);
    }));

  it("xackdel defaults to keepref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xgroup("create", "s1", "g2", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xreadgroup("g2", "c2", "s1", ">");

      expect(await r().xackdel("s1", "g1", "0-1")).toEqual([1]);

      const pending = (await r().xpending("s1", "g2", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1"]);
    }));

  it("xackdel with keepref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xgroup("create", "s1", "g2", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xreadgroup("g2", "c2", "s1", ">");

      expect(await r().xackdel("s1", "g1", "0-1", { keepref: true })).toEqual([1]);

      const pending = (await r().xpending("s1", "g2", "-", "+", 10)) as PendingDetail[];
      expect(pending.map((d) => d["entry_id"])).toEqual(["0-1"]);
    }));

  it("xackdel with delref", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xgroup("create", "s1", "g2", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xreadgroup("g2", "c2", "s1", ">");

      expect(await r().xackdel("s1", "g1", "0-1", { delref: true })).toEqual([1]);

      expect((await r().xpending("s1", "g2", "-", "+", 10)) as PendingDetail[]).toEqual([]);
    }));

  it("xackdel with acked", () =>
    t.targetVersion("8.2.0", async () => {
      await r().xadd("s1", { f: "1" }, { id: "0-1" });
      await r().xadd("s1", { f: "2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xgroup("create", "s1", "g2", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xreadgroup("g2", "c2", "s1", ">");
      await r().xack("s1", "g2", "0-1");

      expect(await r().xackdel("s1", "g1", "0-1", "0-2", { acked: true })).toEqual([1, 2]);
      expect((await r().xrange("s1", "-", "+")).map((e) => e[0])).toEqual(["0-2"]);
    }));

  it("xackdel with incompatible options", () =>
    t.targetVersion("8.2.0", async () => {
      await expect(async () => {
        await r().xackdel("s1", "g1", "0-1", { keepref: true, delref: true });
      }).rejects.toThrow(ArgumentError);
      await expect(async () => {
        await r().xackdel("s1", "g1", "0-1", { delref: true, acked: true });
      }).rejects.toThrow(ArgumentError);
    }));

  it("xackdel with invalid arguments", () =>
    t.targetVersion("8.2.0", async () => {
      await expect(async () => {
        await r().xackdel("s1", "g1", []);
      }).rejects.toThrow(CommandError);
    }));

  it("xnack with fail mode", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xnack("s1", "g1", "FAIL", "0-1", "0-2")).toBe(2);

      const consumers = ((await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[]).map(
        (d) => d["consumer"],
      );
      expect(consumers).toEqual(["", ""]);
    }));

  it("xnack with silent and fatal modes and arrayed ids", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xnack("s1", "g1", "silent", ["0-1"])).toBe(1);
      expect(await r().xnack("s1", "g1", "FATAL", "0-2")).toBe(1);
    }));

  it("xnack ignores non pending ids", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");

      expect(await r().xnack("s1", "g1", "FAIL", "0-1")).toBe(0);
    }));

  it("xnack released entries are immediately claimable", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xnack("s1", "g1", "FAIL", "0-1");

      const claimed = await r().xclaim("s1", "g1", "c2", 0, "0-1");

      expect(claimed.map((e) => (e as StreamEntry)[0])).toEqual(["0-1"]);
    }));

  it("xnack with retrycount", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");

      expect(await r().xnack("s1", "g1", "FAIL", "0-1", { retrycount: 5 })).toBe(1);
      expect(((await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[])[0]["count"]).toBe(
        5,
      );
    }));

  it("xnack with force", () =>
    t.targetVersion("8.8", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "0");
      await r().xreadgroup("g1", "c1", "s1", ">");
      await r().xack("s1", "g1", "0-1");

      expect(await r().xnack("s1", "g1", "FAIL", "0-1")).toBe(0);
      expect(await r().xnack("s1", "g1", "FAIL", "0-1", { force: true })).toBe(1);
    }));

  it("xnack with invalid mode", () =>
    t.targetVersion("8.8", async () => {
      await expect(async () => {
        await r().xnack("s1", "g1", "BOGUS", "0-1");
      }).rejects.toThrow(ArgumentError);
    }));

  it("xack with invalid arguments", async () => {
    await expect(async () => {
      await r().xack(null!, null!, null!);
    }).rejects.toThrow(TypeError);
    expect(await r().xack("", "", "")).toBe(0);
    await expect(async () => {
      await r().xack("", "", []);
    }).rejects.toThrow(CommandError);
    expect(await r().xack("", "", [""])).toBe(0);
  });

  it("xclaim with splatted entry ids", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3")) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with arrayed entry ids", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, ["0-2", "0-3"])) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with idle option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3", {
      idle: 0,
    })) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with time option", async () => {
    const time = String(Date.now());
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3", {
      time: time,
    })) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with retrycount option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3", {
      retrycount: 10,
    })) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with force option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = (await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3", {
      force: true,
    })) as StreamEntry[];

    expect(actual.map((e) => e[0])).toEqual(["0-2", "0-3"]);
    expect(actual.map((i) => (i.at(-1) as Record<string, string>)["f"])).toEqual(["v2", "v3"]);
  });

  it("xclaim with justid option", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = await r().xclaim("s1", "g1", "c2", 10, "0-2", "0-3", { justid: true });

    expect(actual.length).toBe(2);
    expect(actual[0]).toBe("0-2");
    expect(actual[1]).toBe("0-3");
  });

  it("xclaim with invalid arguments", async () => {
    await expect(async () => {
      await r().xclaim(null!, null!, null!, null!, null!);
    }).rejects.toThrow(TypeError);
    await expect(async () => {
      await r().xclaim("", "", "", "" as unknown as number, "");
    }).rejects.toThrow(CommandError);
  });

  it("xautoclaim", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 10, "0-0");

    expect(actual["next"]).toBe("0-0");
    expect(actual["entries"].map((e) => (e as StreamEntry)[0])).toEqual(["0-2", "0-3"]);
    expect(
      actual["entries"].map((i) => ((i as StreamEntry).at(-1) as Record<string, string>)["f"]),
    ).toEqual(["v2", "v3"]);
    expect(actual["deleted"]).toEqual([]);
  });

  it("xautoclaim with justid option", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 10, "0-0", { justid: true });

    expect(actual["next"]).toBe("0-0");
    expect(actual["entries"]).toEqual(["0-2", "0-3"]);
  });

  it("xautoclaim with count option", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 10, "0-0", { count: 1 });

    expect(actual["next"]).toBe("0-3");
    expect(actual["entries"].map((e) => (e as StreamEntry)[0])).toEqual(["0-2"]);
    expect(
      actual["entries"].map((i) => ((i as StreamEntry).at(-1) as Record<string, string>)["f"]),
    ).toEqual(["v2"]);
  });

  it("xautoclaim with larger interval", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 36_000, "0-0");

    expect(actual["next"]).toBe("0-0");
    expect(actual["entries"]).toEqual([]);
  });

  it("xautoclaim with deleted entry", async () => {
    await t.omitVersion("6.2.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xdel("s1", "0-2");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 0, "0-0");

    expect(actual["next"]).toBe("0-0");
    expect(actual["entries"]).toEqual([]);

    expect(actual["deleted"]).toEqual(
      (await t.version()).greaterThanOrEqual("7.0.0") ? ["0-2"] : [],
    );
  });

  it("xautoclaim with deleted entry and justid option", async () => {
    await t.omitVersion("7.0.0");

    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xdel("s1", "0-2");
    await rbFSleep(0.01);

    const actual = await r().xautoclaim("s1", "g1", "c2", 0, "0-0", { justid: true });

    expect(actual["next"]).toBe("0-0");
    expect(actual["entries"]).toEqual(["0-3"]);
    expect(actual["deleted"]).toEqual(["0-2"]);
  });

  it("xpending", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");

    const actual = (await r().xpending("s1", "g1")) as Info;

    expect(actual["size"]).toBe(2);
    expect(actual["min_entry_id"]).toBe("0-2");
    expect(actual["max_entry_id"]).toBe("0-3");
    expect((actual["consumers"] as Record<string, string>)["c1"]).toBe("2");
  });

  it("xpending with range options", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xadd("s1", { f: "v4" }, { id: "0-4" });
    await r().xreadgroup("g1", "c2", "s1", ">");

    const actual = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];

    expect(actual.length).toBe(3);
    expect(actual[0]["entry_id"]).toBe("0-2");
    expect(actual[0]["consumer"]).toBe("c1");
    expect(actual[0]["elapsed"] >= 0).toBe(true);
    expect(actual[0]["count"]).toBe(1);
    expect(actual[1]["entry_id"]).toBe("0-3");
    expect(actual[1]["consumer"]).toBe("c1");
    expect(actual[1]["elapsed"] >= 0).toBe(true);
    expect(actual[1]["count"]).toBe(1);
    expect(actual[2]["entry_id"]).toBe("0-4");
    expect(actual[2]["consumer"]).toBe("c2");
    expect(actual[2]["elapsed"] >= 0).toBe(true);
    expect(actual[2]["count"]).toBe(1);
  });

  it("xpending with exclusive range options", () =>
    t.targetVersion("6.2", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "$");
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xadd("s1", { f: "v3" }, { id: "0-3" });
      await r().xadd("s1", { f: "v4" }, { id: "0-4" });
      await r().xreadgroup("g1", "c1", "s1", ">");

      const actual = (await r().xpending("s1", "g1", "(0-2", "(0-4", 10)) as PendingDetail[];

      expect(actual.length).toBe(1);
      expect(actual[0]["entry_id"]).toBe("0-3");
      expect(actual[0]["consumer"]).toBe("c1");
    }));

  it("xpending with range and idle options", () =>
    t.targetVersion("6.2", async () => {
      await r().xadd("s1", { f: "v1" }, { id: "0-1" });
      await r().xgroup("create", "s1", "g1", "$");
      await r().xadd("s1", { f: "v2" }, { id: "0-2" });
      await r().xadd("s1", { f: "v3" }, { id: "0-3" });
      await r().xreadgroup("g1", "c1", "s1", ">");

      let actual = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(actual.length).toBe(2);
      actual = (await r().xpending("s1", "g1", "-", "+", 10, { idle: 10 })) as PendingDetail[];
      expect(actual.length).toBe(0);
      await rbFSleep(0.1);
      actual = (await r().xpending("s1", "g1", "-", "+", 10, { idle: 10 })) as PendingDetail[];
      expect(actual.length).toBe(2);

      await r().xadd("s1", { f: "v4" }, { id: "0-4" });
      await r().xreadgroup("g1", "c2", "s1", ">");

      actual = (await r().xpending("s1", "g1", "-", "+", 10, { idle: 1000 })) as PendingDetail[];
      expect(actual.length).toBe(0);

      actual = (await r().xpending("s1", "g1", "-", "+", 10)) as PendingDetail[];
      expect(actual.length).toBe(3);
      actual = (await r().xpending("s1", "g1", "-", "+", 10, { idle: 10 })) as PendingDetail[];
      expect(actual.length).toBe(2);
      await rbFSleep(0.01);
      actual = (await r().xpending("s1", "g1", "-", "+", 10, { idle: 10 })) as PendingDetail[];
      expect(actual.length).toBe(3);

      expect(actual[0]["entry_id"]).toBe("0-2");
      expect(actual[0]["consumer"]).toBe("c1");
      expect(actual[0]["elapsed"] >= 0).toBe(true);
      expect(actual[0]["count"]).toBe(1);
      expect(actual[1]["entry_id"]).toBe("0-3");
      expect(actual[1]["consumer"]).toBe("c1");
      expect(actual[1]["elapsed"] >= 0).toBe(true);
      expect(actual[1]["count"]).toBe(1);
      expect(actual[2]["entry_id"]).toBe("0-4");
      expect(actual[2]["consumer"]).toBe("c2");
      expect(actual[2]["elapsed"] >= 0).toBe(true);
      expect(actual[2]["count"]).toBe(1);
    }));

  it("xpending with range and consumer options", async () => {
    await r().xadd("s1", { f: "v1" }, { id: "0-1" });
    await r().xgroup("create", "s1", "g1", "$");
    await r().xadd("s1", { f: "v2" }, { id: "0-2" });
    await r().xadd("s1", { f: "v3" }, { id: "0-3" });
    await r().xreadgroup("g1", "c1", "s1", ">");
    await r().xadd("s1", { f: "v4" }, { id: "0-4" });
    await r().xreadgroup("g1", "c2", "s1", ">");

    const actual = (await r().xpending("s1", "g1", "-", "+", 10, "c1")) as PendingDetail[];

    expect(actual.length).toBe(2);
    expect(actual[0]["entry_id"]).toBe("0-2");
    expect(actual[0]["consumer"]).toBe("c1");
    expect(actual[0]["elapsed"] >= 0).toBe(true);
    expect(actual[0]["count"]).toBe(1);
    expect(actual[1]["entry_id"]).toBe("0-3");
    expect(actual[1]["consumer"]).toBe("c1");
    expect(actual[1]["elapsed"] >= 0).toBe(true);
    expect(actual[1]["count"]).toBe(1);
  });
}
