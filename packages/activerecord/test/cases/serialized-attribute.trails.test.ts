import { describe, it, expect } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base, loadSerializedAttributes } from "../../lib/index.js";
import { fixtures } from "../support/use-fixtures.js";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { buildColumnSerializer } from "../../lib/attribute-methods/serialization.js";
import { YAMLColumn } from "../../lib/coders/yaml-column.js";

describe("SerializedAttributeTest", () => {
  it("coder YAML builds a YAMLColumn, as coder YAMLColumn does", () => {
    const viaYaml = buildColumnSerializer("content", YAML, Object);
    const viaColumn = buildColumnSerializer("content", YAMLColumn, Object);

    expect(viaYaml).toBeInstanceOf(YAMLColumn);
    expect(viaColumn).toBeInstanceOf(YAMLColumn);
    expect((viaYaml as YAMLColumn).dump({ a: 1 })).toBe((viaColumn as YAMLColumn).dump({ a: 1 }));
  });
});

class Loaded {
  constructor(readonly text: string) {}
  equals(other: unknown): boolean {
    return other instanceof Loaded && other.text === this.text;
  }
}

const AsyncCoder = {
  loadsAsync: true,
  rejectNext: false,
  load(value: unknown): Promise<Loaded> | null {
    if (value == null) return null;
    if (AsyncCoder.rejectNext) return Promise.reject(new Error("load failed"));
    return Promise.resolve(new Loaded(String(value)));
  },
  dump(value: unknown): string | null {
    return value == null ? null : (value as Loaded).text;
  },
};

class AsyncCoderTopic extends Base {
  declare content: Loaded | null;
  declare parent_id: number | null;
  static {
    this.tableName = "topics";
    this.serialize("content", { coder: AsyncCoder });
    constSet(TopLevel, "AsyncCoderTopic", this);
    this.hasMany("replies", { className: "AsyncCoderTopic", foreignKey: "parent_id" });
    this.belongsTo("parent", { className: "AsyncCoderTopic", foreignKey: "parent_id" });
  }
}

async function createTopicWithReply(): Promise<AsyncCoderTopic> {
  const topic = new AsyncCoderTopic();
  topic.content = new Loaded("parent");
  await loadSerializedAttributes(topic);
  await topic.saveBang();
  const reply = new AsyncCoderTopic();
  reply.content = new Loaded("reply");
  reply.parent_id = topic.id as number;
  await loadSerializedAttributes(reply);
  await reply.saveBang();
  return topic;
}

const AsyncDumpCoder = {
  loadsAsync: true,
  load(value: unknown): Promise<Loaded> | null {
    return value == null ? null : Promise.resolve(new Loaded(String(value)));
  },
  dump(value: unknown): string | null | Promise<string> {
    if (value == null) return null;
    if (value instanceof Loaded) return value.text;
    return Promise.resolve(String(value).toUpperCase());
  },
};

class AsyncDumpTopic extends Base {
  declare content: Loaded | null;
  static {
    this.tableName = "topics";
    this.serialize("content", { coder: AsyncDumpCoder });
  }
}

const CountingCoder = {
  loads: 0,
  load(value: unknown): string | null {
    if (value == null) return null;
    CountingCoder.loads += 1;
    return String(value);
  },
  dump(value: unknown): string | null {
    return value == null ? null : String(value);
  },
};

class CountingCoderTopic extends Base {
  declare content: string | null;
  static {
    this.tableName = "topics";
    this.serialize("content", { coder: CountingCoder });
  }
}

const VisitCountingCoder = {
  visits: 0,
  get loadsAsync(): boolean {
    VisitCountingCoder.visits += 1;
    return true;
  },
  load: AsyncCoder.load,
  dump: AsyncCoder.dump,
};

class VisitCountingTopic extends Base {
  declare content: Loaded | null;
  declare parent_id: number | null;
  static sharedParent: VisitCountingTopic | null = null;
  static {
    this.tableName = "topics";
    this.serialize("content", { coder: VisitCountingCoder });
    constSet(TopLevel, "VisitCountingTopic", this);
    this.hasMany("replies", {
      className: "VisitCountingTopic",
      foreignKey: "parent_id",
      inverseOf: "parent",
    });
    this.belongsTo("parent", {
      className: "VisitCountingTopic",
      foreignKey: "parent_id",
      inverseOf: "replies",
    });
    this.afterInitialize((record: VisitCountingTopic) => {
      const parent = VisitCountingTopic.sharedParent;
      if (parent) record.association("parent").target = parent;
    });
  }
}

describe("SerializedAttributeTest with an async coder", () => {
  fixtures(["topics"]);

  it("loads an async coder's value when the record is built and after save", async () => {
    const topic = new AsyncCoderTopic();
    topic.content = new Loaded("hello");
    await loadSerializedAttributes(topic);
    expect(topic.content).toEqual(new Loaded("hello"));

    await topic.saveBang();
    expect(topic.content).toBeInstanceOf(Loaded);

    const found = await AsyncCoderTopic.find(topic.id);
    expect(found.content).toEqual(new Loaded("hello"));
    const [bySql] = await AsyncCoderTopic.findBySql(
      `SELECT * FROM topics WHERE id = ${Number(topic.id)}`,
    );
    expect(bySql.content).toEqual(new Loaded("hello"));
  });

  it("walks a preloaded graph once per visited set and resolves every record in it", async () => {
    const topic = await createTopicWithReply();
    const [found] = await AsyncCoderTopic.where({ id: topic.id }).includes({ replies: "parent" });
    const [reply] = found.association("replies").target as AsyncCoderTopic[];
    expect(found.content).toEqual(new Loaded("parent"));
    expect(reply.content).toEqual(new Loaded("reply"));

    const seen = new Set<object>();
    await loadSerializedAttributes(found, seen);
    expect(seen.has(reply)).toBe(true);
    expect(loadSerializedAttributes(reply, seen)).toBeUndefined();
    expect(loadSerializedAttributes(found, seen)).toBeUndefined();
  });

  describe("visits each record of a loaded batch once", () => {
    const visits = async (load: () => Promise<unknown>) => {
      VisitCountingCoder.visits = 0;
      await load();
      return VisitCountingCoder.visits;
    };
    const createTopicWithReplies = async () => {
      const topic = await createTopicWithReply();
      for (const text of ["second", "third"]) {
        const reply = new AsyncCoderTopic();
        reply.content = new Loaded(text);
        reply.parent_id = topic.id as number;
        await loadSerializedAttributes(reply);
        await reply.saveBang();
      }
      return VisitCountingTopic.find(topic.id);
    };
    const withSharedParent = async (load: (parentId: number) => Promise<unknown>) => {
      const parent = await createTopicWithReplies();
      VisitCountingTopic.sharedParent = parent;
      try {
        return await visits(() => load(Number(parent.id)));
      } finally {
        VisitCountingTopic.sharedParent = null;
      }
    };

    it("through includes", async () => {
      const { id } = await createTopicWithReplies();
      const load = () => VisitCountingTopic.where({ id }).includes("replies").toArray();
      expect(await visits(load)).toBe(5);
    });

    it("through a relation load", async () => {
      const load = (parent_id: number) => VisitCountingTopic.where({ parent_id }).toArray();
      expect(await withSharedParent(load)).toBe(4);
    });

    it("through loadAsync", async () => {
      const load = (parent_id: number) =>
        VisitCountingTopic.where({ parent_id }).loadAsync().toArray();
      expect(await withSharedParent(load)).toBe(4);
    });

    it("through findBySql and asyncFindBySql", async () => {
      const sql = (id: number) => `SELECT * FROM topics WHERE parent_id = ${id}`;
      expect(await withSharedParent((id) => VisitCountingTopic.findBySql(sql(id)))).toBe(4);
      expect(await withSharedParent((id) => VisitCountingTopic.asyncFindBySql(sql(id)))).toBe(4);
    });
  });

  it("surfaces a rejection from the coder's load at the awaited find", async () => {
    const topic = new AsyncCoderTopic();
    topic.content = new Loaded("boom");
    await loadSerializedAttributes(topic);
    await topic.saveBang();

    AsyncCoder.rejectNext = true;
    try {
      await expect(AsyncCoderTopic.find(topic.id)).rejects.toThrow("load failed");
    } finally {
      AsyncCoder.rejectNext = false;
    }
  });

  it("writes the value an async dump produced once the writer has awaited it", async () => {
    const topic = new AsyncDumpTopic();
    (topic as unknown as { content: unknown }).content = "shout";
    await loadSerializedAttributes(topic);
    expect(topic.content).toEqual(new Loaded("SHOUT"));

    await topic.saveBang();
    const found = await AsyncDumpTopic.find(topic.id);
    expect(found.content).toEqual(new Loaded("SHOUT"));
    expect(found.content!.text).toBe("SHOUT");
  });

  it("loads an async coder's value on preloaded association targets", async () => {
    const topic = await createTopicWithReply();
    const [found] = await AsyncCoderTopic.where({ id: topic.id }).preload("replies");
    const replies = await (
      found as unknown as { replies: { toArray(): Promise<AsyncCoderTopic[]> } }
    ).replies.toArray();
    expect(replies.map((r) => r.content)).toEqual([new Loaded("reply")]);
  });

  it("loads an async coder's value on JOIN eager-loaded association targets", async () => {
    const topic = await createTopicWithReply();
    const [found] = await AsyncCoderTopic.where({ id: topic.id }).eagerLoad("replies");
    expect(found.content).toEqual(new Loaded("parent"));
    const replies = found.association("replies").target as AsyncCoderTopic[];
    expect(replies.map((r) => r.content)).toEqual([new Loaded("reply")]);
  });

  it("loads an async coder's value on an association load", async () => {
    const topic = await createTopicWithReply();
    const [reply] = await (
      topic as unknown as { replies: { toArray(): Promise<AsyncCoderTopic[]> } }
    ).replies.toArray();
    expect(reply.content).toEqual(new Loaded("reply"));
    const parent = await (reply as unknown as { parent: Promise<AsyncCoderTopic> }).parent;
    expect(parent.content).toEqual(new Loaded("parent"));
  });

  it("runs a sync user coder's load only on the first read", async () => {
    const id = await (await Base.leaseConnection()).selectValue("SELECT MAX(id) FROM topics");
    await CountingCoderTopic.where({ id }).updateAll("content = 'once'");
    CountingCoder.loads = 0;

    const found = await CountingCoderTopic.find(id);
    expect(CountingCoder.loads).toBe(0);
    expect(found.content).toBe("once");
    expect(CountingCoder.loads).toBe(1);
  });

  it("tells an async function load apart without a declaration", async () => {
    class AsyncFunctionTopic extends Base {
      declare content: Loaded | null;
      static {
        this.tableName = "topics";
        this.serialize("content", {
          coder: {
            load: async (value: unknown) => (value == null ? null : new Loaded(String(value))),
            dump: (value: unknown) => (value == null ? null : (value as Loaded).text),
          },
        });
      }
    }
    const topic = await AsyncFunctionTopic.create({ content: new Loaded("x") });
    expect(topic.content).toEqual(new Loaded("x"));
    expect((await AsyncFunctionTopic.find(topic.id)).content).toEqual(new Loaded("x"));
  });

  it("writes the assigned value on create and save", async () => {
    const connection = await Base.leaseConnection();
    const stored = (id: unknown) =>
      connection.selectValue(`SELECT content FROM topics WHERE id = ${Number(id)}`);

    const created = await AsyncCoderTopic.create({ content: new Loaded("x") });
    expect(created.content).toEqual(new Loaded("x"));
    expect(await stored(created.id)).toBe("x");

    created.content = new Loaded("y");
    await created.save();
    expect(await stored(created.id)).toBe("y");

    await created.updateBang({ content: new Loaded("z") });
    expect(await stored(created.id)).toBe("z");
    expect((await AsyncCoderTopic.find(created.id)).content).toEqual(new Loaded("z"));
  });

  it("writes the value a callback assigns, and validates the loaded value", async () => {
    const seen: unknown[] = [];
    class CallbackTopic extends Base {
      declare content: Loaded | null;
      static {
        this.tableName = "topics";
        this.serialize("content", { coder: AsyncCoder });
        this.validate((record: CallbackTopic) => {
          seen.push(record.content);
        });
        this.beforeSave((record: CallbackTopic) => {
          record.content = new Loaded("callback");
        });
      }
    }
    const topic = await CallbackTopic.create({ content: new Loaded("x") });
    expect(seen).toEqual([new Loaded("x")]);
    expect((await AsyncCoderTopic.find(topic.id)).content).toEqual(new Loaded("callback"));
  });

  it("loads an async coder's value on a model whose attribute types changed after a load", async () => {
    class LateAsyncTopic extends Base {
      declare content: unknown;
      static {
        this.tableName = "topics";
      }
    }
    const created = new AsyncCoderTopic();
    created.content = new Loaded("late");
    await loadSerializedAttributes(created);
    await created.saveBang();
    await LateAsyncTopic.find(created.id);
    LateAsyncTopic.defineAttribute("content", AsyncCoderTopic.typeForAttribute("content"));

    const topic = new LateAsyncTopic();
    topic.content = new Loaded("late");
    await loadSerializedAttributes(topic);
    expect(topic.content).toEqual(new Loaded("late"));
  });
});

describe("SerializedAttributeTest", () => {
  fixtures([]);

  it.each([
    ["an async load", AsyncCoderTopic],
    ["an async load and dump", AsyncDumpTopic],
  ])("bulk writes store what create stores with %s", async (_name, klass) => {
    const content = () => new Loaded("Written") as never;
    const created = await klass.create({ content: content() });
    const raw = await klass.withConnection((c) =>
      c.selectValue(`SELECT content FROM topics WHERE id = ${created.id}`),
    );
    expect(raw).toBe("Written");

    await klass.insertAllBang([{ id: 9001, content: content() }]);
    await klass.insertAll([{ id: 9002, content: content() }]);
    await klass.upsertAll([{ id: 9003, content: content() }]);
    await klass.where({ id: created.id }).updateAll({ content: content() });
    for (const id of [9001, 9002, 9003, created.id]) {
      expect(
        await klass.withConnection((c) =>
          c.selectValue(`SELECT content FROM topics WHERE id = ${id}`),
        ),
      ).toBe(raw);
    }
  });
});
