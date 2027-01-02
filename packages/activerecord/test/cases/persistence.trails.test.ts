import { Time as RubyTime } from "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { TouchAllOptions } from "../../lib/timestamp.js";
import { DescendantsTracker } from "@blazetrails/activesupport";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { BigDecimal } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect } from "vitest";
import { ActiveRecordError, RecordInvalid } from "../../lib/index.js";
import { fixtures } from "../support/use-fixtures.js";
import { repairValidations } from "./validations-repair-helper.js";
import { Topic as CanonicalTopic } from "../models/topic.js";
import { Developer as CanonicalDeveloper } from "../models/developer.js";
import { Item as CanonicalItem } from "../models/item.js";
import { ClothingItem } from "../models/clothing-item.js";
import { NumericData } from "../models/numeric-data.js";
import { Minimalistic } from "../models/minimalistic.js";
import { Minivan } from "../models/minivan.js";
import { Aircraft } from "../models/aircraft.js";
import { Post as CanonicalPost, SpecialPost } from "../models/post.js";
import { Comment } from "../models/comment.js";
import { Company } from "../models/company.js";
import { Notifications } from "@blazetrails/activesupport";
import type { Base } from "../../lib/base.js";
import { queryConstraints, queryConstraintsList } from "../../lib/persistence.js";

describe("PersistenceTest (trails)", () => {
  const Topic = CanonicalTopic;
  fixtures(["topics", "developers"]);

  it("update with parallel ids + attrs arrays updates each record", async () => {
    const t1 = await Topic.create({ title: "a" });
    const t2 = await Topic.create({ title: "b" });
    const result = await Topic.update([t1.id, t2.id], [{ title: "x" }, { title: "y" }]);
    expect(result).toHaveLength(2);
    expect((await Topic.find(t1.id)).title).toBe("x");
    expect((await Topic.find(t2.id)).title).toBe("y");
  });

  it("updateAttribute awaits a class's own async writer", async () => {
    class AsyncWriterTopic extends Topic {
      async setTitle(title: string): Promise<void> {
        await Promise.resolve();
        this.title = `written ${title}`;
      }
      "title="(title: string): Promise<void> {
        return this.setTitle(title);
      }
    }
    const topic = (await Topic.find(1)).becomes(AsyncWriterTopic);
    await topic.updateAttribute("title", "once");
    expect((await Topic.find(1)).title).toBe("written once");
    await topic.updateAttributeBang("title", "twice");
    expect((await Topic.find(1)).title).toBe("written twice");
  });

  it("an unknown key in a touch option raises ArgumentError", async () => {
    const topic = await Topic.find(1);
    const options = { tiem: RubyTime.utc(2024, 3, 31) } as TouchAllOptions;
    const unknownKeyword = new ArgumentError("unknown keyword: :tiem");

    await expect(topic.updateColumns({ title: "x", touch: options })).rejects.toThrow(
      unknownKeyword,
    );
    await expect(Topic.where({ id: 1 }).touchAll(options)).rejects.toThrow(unknownKeyword);
    await expect(Topic.updateCounters(1, { replies_count: 1, touch: options })).rejects.toThrow(
      unknownKeyword,
    );
  });

  it("update with just attrs applies to every record in scope (:all default)", async () => {
    await Topic.create({ title: "a" });
    await Topic.create({ title: "b" });
    const result = await Topic.update({ title: "same" });
    const all = await Topic.all();
    expect(result).toHaveLength(all.length);
    expect(all.every((t) => t.title === "same")).toBe(true);
  });

  it("reload replaces the attributes of a record loaded with a selected alias", async () => {
    const topic = (await Topic.select("id, title AS aliased_title").first()) as InstanceType<
      typeof Topic
    >;
    expect(topic.readAttribute("aliased_title")).toBe("The First Topic");

    await topic.reload();

    expect(topic.hasAttribute("aliased_title")).toBe(false);
    expect(topic.readAttribute("aliased_title")).toBeNull();
    expect(topic.title).toBe("The First Topic");
  });

  it("create awaits an async block before saving", async () => {
    const topic = await Topic.create({ title: "before" }, async (t: Base) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      (t as InstanceType<typeof Topic>).title = "after";
    });
    expect((await Topic.find(topic.id)).title).toBe("after");
  });

  it("create! awaits an async block before saving", async () => {
    const topic = await Topic.createBang({ title: "before" }, async (t: Base) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      (t as InstanceType<typeof Topic>).title = "after";
    });
    expect((await Topic.find(topic.id)).title).toBe("after");
  });

  it("create runs after_initialize once an async block settles", async () => {
    class Settled extends Topic {}
    let seen: unknown;
    Settled.afterInitialize((record: Base) => {
      seen = (record as InstanceType<typeof Topic>).title;
    });
    await Settled.create({ title: "before" }, async (t: Base) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      (t as InstanceType<typeof Topic>).title = "after";
    });
    expect(seen).toBe("after");
  });

  it("a bare new runs the block and the initialize callbacks once", () => {
    class Counted extends Topic {}
    let initialized = 0;
    Counted.afterInitialize(() => {
      initialized += 1;
    });
    let yielded = 0;
    const topic = new Counted({ title: "a" }, () => {
      yielded += 1;
    });
    expect(topic).toBeInstanceOf(Counted);
    expect([initialized, yielded]).toEqual([1, 1]);
  });

  it("after_initialize sees every attribute when an earlier writer is async", async () => {
    let seen: unknown[] = [];
    class Deferred extends Topic {
      async setAttachment(_value: unknown): Promise<void> {
        await Promise.resolve();
        this.writeAttribute("content", "attached");
      }
    }
    Deferred.afterInitialize((record: Deferred) => {
      seen = [record.title, record.content, record.author_name];
    });
    const topic = await Deferred.create(
      { attachment: "file", title: "after" } as Record<string, unknown>,
      async (record: Base) => {
        (record as Deferred).author_name = "block";
      },
    );
    expect(seen).toEqual(["after", "attached", "block"]);
    expect(topic.isPersisted()).toBe(true);
  });

  it("after_initialize sees an async block's writes when an earlier writer is async", async () => {
    let seen: unknown;
    class DeferredBlock extends Topic {
      async setAttachment(_value: unknown): Promise<void> {
        await Promise.resolve();
      }
    }
    DeferredBlock.afterInitialize((record: DeferredBlock) => {
      seen = record.author_name;
    });
    await DeferredBlock.create(
      { attachment: "file" } as Record<string, unknown>,
      async (record: Base) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        (record as DeferredBlock).author_name = "block";
      },
    );
    expect(seen).toBe("block");
  });

  it("create inside a scope keeps an explicit attribute over the scope's", async () => {
    const scope = Topic.where({ title: "scoped", author_name: "Scope" });
    const topic = await scope.scoping(() => Topic.create({ title: "explicit" }));
    expect([topic.title, topic.author_name]).toEqual(["explicit", "Scope"]);
    const built = scope.scoping(() => new Topic({ title: "explicit" }));
    expect([built.title, built.author_name]).toEqual(["explicit", "Scope"]);
  });

  it("create with an array recurses and returns an array of records", async () => {
    const result = await Topic.create([{ title: "a" }, { title: "b" }]);
    expect(result).toHaveLength(2);
    expect(result[0].isPersisted()).toBe(true);
    expect(result.map((t) => t.title)).toEqual(["a", "b"]);
  });

  it("createBang with an array recurses and returns an array of records", async () => {
    const result = await Topic.createBang([{ title: "a" }, { title: "b" }]);
    expect(result).toHaveLength(2);
    expect(result.every((t) => t.isPersisted())).toBe(true);
  });

  it("build is an alias for new and supports array + block", () => {
    const single = Topic.build({ title: "a" }, (r) => {
      r.title = "mutated";
    });
    expect(single.isNewRecord()).toBe(true);
    expect(single.title).toBe("mutated");

    const many = Topic.build([{ title: "b" }, { title: "c" }]);
    expect(many).toHaveLength(2);
    expect(many.every((t) => t.isNewRecord())).toBe(true);
  });

  it("create yields to block before save", async () => {
    const t = await Topic.create({ title: "a" }, (record) => {
      record.title = "mutated-by-block";
    });
    expect(t.title).toBe("mutated-by-block");
    expect(t.isPersisted()).toBe(true);
    const reloaded = await Topic.find(t.id);
    expect(reloaded.title).toBe("mutated-by-block");
  });

  it("createBang with an array stops at the first invalid record", async () => {
    await repairValidations(Topic, async () => {
      Topic.validatesPresenceOf("title");

      await expect(
        Topic.createBang([{ title: "first" }, { title: "" }, { title: "third" }]),
      ).rejects.toThrow();

      expect(await Topic.all().where({ title: "first" }).isExists()).toBe(true);
      expect(await Topic.all().where({ title: "third" }).isExists()).toBe(false);
    });
  });

  it("create with array yields to block for each record", async () => {
    let calls = 0;
    await Topic.create([{ title: "a" }, { title: "b" }], () => {
      calls++;
    });
    expect(calls).toBe(2);
  });

  it("update rejects a Base instance", async () => {
    const t = await Topic.create({ title: "a" });
    const update = Topic.update as (ids: unknown, attrs: unknown) => Promise<unknown>;
    await expect(update(t, { title: "x" })).rejects.toThrow(/ActiveRecord::Base/);
  });

  it("save! runs validations before the destroyed guard", async () => {
    const developer = new CanonicalDeveloper({ name: "DC", salary: 1_000_000 });
    (developer as unknown as { _destroyed: boolean })._destroyed = true;
    await expect(developer.saveBang()).rejects.toThrow(RecordInvalid);
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["items"]);

  const Item = CanonicalItem;

  it("destroyBy destroys matching records with callbacks", async () => {
    await Item.create({ name: "A" });
    await Item.create({ name: "B" });
    await Item.create({ name: "A" });

    const destroyed = await Item.destroyBy({ name: "A" });
    expect(destroyed).toHaveLength(2);
    expect(await Item.where({ name: "A" }).count()).toBe(0);
    expect(await Item.where({ name: "B" }).count()).toBe(1);
  });

  it("deleteBy deletes matching records without callbacks", async () => {
    await Item.create({ name: "A" });
    await Item.create({ name: "B" });

    const count = await Item.deleteBy({ name: "A" });
    expect(count).toBe(1);
    expect(await Item.where({ name: "A" }).count()).toBe(0);
    expect(await Item.where({ name: "B" }).count()).toBe(1);
  });
});

describe("PersistenceTest (trails)", () => {
  const { self, clothingItems } = fixtures(["clothingItems"]);

  it("updateColumns targets query_constraints columns in the WHERE", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await clothingItem.updateColumns({ description: "Lovely green t-shirt" });
    });
    const sql = sqls.find((s) => /^UPDATE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);

    const reloaded = await ClothingItem.findBy({ id: clothingItem.id });
    expect(reloaded?.description).toBe("Lovely green t-shirt");
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["topics"]);

  it("persist inherited class with different table name and predeclared attribute", async () => {
    await Minimalistic.create({});

    class MinimalisticAircraft extends Minimalistic {
      static tableName = "aircraft";
      static {
        this.attribute("wingspan", "integer");
      }
    }
    constSet(TopLevel, "MinimalisticAircraft", MinimalisticAircraft);
    DescendantsTracker.registerSubclass(Minimalistic, MinimalisticAircraft);

    await Aircraft.resetColumnInformation();

    const before = await Aircraft.count();
    const aircraft = (await MinimalisticAircraft.create({ name: "Wright Flyer" })) as unknown as {
      name: string | null;
      wingspan: unknown;
      save: () => Promise<unknown>;
    };
    aircraft.name = "Wright Glider";
    await aircraft.save();
    expect(await Aircraft.count()).toBe(before + 1);

    const last = (await Aircraft.last()) as unknown as { name: string | null } | null;
    expect(last?.name).toBe("Wright Glider");
    expect(MinimalisticAircraft.columnNames()).not.toContain("expires_at");
    expect(MinimalisticAircraft.columnNames()).toContain("name");
    expect(aircraft.wingspan).toBeNull();
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["companies"]);

  it("becomes bypasses the abstract-instantiation guard", async () => {
    class AbstractFirm extends Company {
      static {
        this.abstractClass = true;
      }
    }
    const company = await Company.first();
    const asAbstract = company!.becomes(AbstractFirm);
    expect(asAbstract).toBeInstanceOf(AbstractFirm);
    expect((asAbstract as unknown as { id: unknown }).id).toBe(company!.id);
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["posts"]);

  it("prefetched pk is re-cast through the primary key's default attribute", async () => {
    class PostWithStringSequence extends (CanonicalPost as unknown as typeof Base) {
      static tableName = "posts";
      static isPrefetchPrimaryKey(): boolean {
        return true;
      }
      static nextSequenceValue(): number {
        return "654321" as unknown as number;
      }
    }
    constSet(TopLevel, "PostWithStringSequence", PostWithStringSequence);
    DescendantsTracker.registerSubclass(CanonicalPost, PostWithStringSequence);

    let insertSql: string | null = null;
    let insertBinds: unknown[] = [];
    const sub = Notifications.subscribe("sql.active_record", (event: unknown) => {
      const payload = (event as { payload?: Record<string, unknown> }).payload;
      if (typeof payload?.sql === "string" && payload.sql.startsWith("INSERT")) {
        insertSql = payload.sql;
        insertBinds = (payload.type_casted_binds ?? []) as unknown[];
      }
    });
    try {
      await PostWithStringSequence.create({ title: "prefetched", body: "b" });
    } finally {
      Notifications.unsubscribe(sub);
    }

    expect(insertSql).not.toBeNull();

    const emitted = [
      insertSql ?? "",
      ...insertBinds.map((b) => (typeof b === "string" ? `'${b}'` : String(b))),
    ].join(" | ");

    expect(emitted).toContain("654321");
    expect(emitted).not.toContain("'654321'");
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["posts"]);

  it("becomes on a partially selected record keeps the missing attributes missing", async () => {
    const post = (await CanonicalPost.select("id").first())!;
    const special = post.becomes(SpecialPost);

    expect(special.id).toBe(post.id);
    expect(() => (special as unknown as { title: string }).title).toThrow(
      /missing attribute|title/i,
    );
  });
});

describe("Persistence.queryConstraintsList (trails)", () => {
  const host = (
    primaryKey: string | string[],
    baseClass?: object,
  ): ThisParameterType<typeof queryConstraintsList> => {
    const klass: Record<string, unknown> = {
      primaryKey,
      isBaseClass: () => baseClass === undefined,
    };
    klass.baseClass = baseClass ?? klass;
    return klass as unknown as ThisParameterType<typeof queryConstraintsList>;
  };

  it("answers a base class's composite primary key and nil for a single one", () => {
    expect(queryConstraintsList.call(host(["shop_id", "id"]))).toEqual(["shop_id", "id"]);
    expect(queryConstraintsList.call(host("id"))).toBeNull();
  });

  it("reads the base class's list when a subclass shares its primary key", () => {
    const base = host(["shop_id", "id"]);
    queryConstraints.call(base, "tenant_id", "id");
    expect(queryConstraintsList.call(host(["shop_id", "id"], base))).toEqual(["tenant_id", "id"]);
  });

  it("answers a subclass's own primary key when it differs from the base class's", () => {
    const base = host(["shop_id", "id"]);
    expect(queryConstraintsList.call(host(["region_id", "id"], base))).toEqual(["region_id", "id"]);
    expect(queryConstraintsList.call(host("uuid", base))).toBeNull();
  });

  it("memoizes on the class it was asked of, not on a subclass's parent", () => {
    const base = host(["shop_id", "id"]);
    const sub = Object.create(base, {
      primaryKey: { value: ["region_id", "id"] },
      isBaseClass: { value: () => false },
      baseClass: { value: base },
    });
    expect(queryConstraintsList.call(base)).toEqual(["shop_id", "id"]);
    expect(queryConstraintsList.call(sub)).toEqual(["region_id", "id"]);
  });
});

describe("PersistenceTest#verifyReadonlyAttribute (trails)", () => {
  fixtures(["minivans"]);

  it("raises ActiveRecordError with Rails' message", async () => {
    const minivan = await Minivan.find("m1");
    await expect(minivan.updateColumn("color", "black")).rejects.toThrow(
      new ActiveRecordError("color is marked as readonly"),
    );
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["posts", "comments"]);

  it("new and create inside a scope on an association take the scope's foreign key", async () => {
    const post = await CanonicalPost.first();
    const scope = Comment.where({ post });
    const built = scope.scoping(() => new Comment({ body: "built" }));
    expect(built.post_id).toBe(post!.id);
    const created = await scope.scoping(() => Comment.create({ body: "created" }));
    expect((await Comment.find(created.id)).post_id).toBe(post!.id);
  });
});

describe("PersistenceTest (trails)", () => {
  fixtures(["topics"]);

  it("increment and decrement add to a decimal as a number", async () => {
    const record = await NumericData.create({ bank_balance: "1.50" });
    const balance = () => record.bank_balance!.toString("F");

    expect(record.increment("bank_balance", 1) && balance()).toBe("2.5");
    expect(record.increment("bank_balance", 0.5) && balance()).toBe("3.0");
    expect(record.decrement("bank_balance", 2) && balance()).toBe("1.0");
  });

  it("incrementBang and decrementBang save a decimal's sum", async () => {
    const { id } = await NumericData.create({
      bank_balance: "1.50",
      big_bank_balance: "1234567890123.45",
    });
    const saved = async () => (await NumericData.find(id)) as NumericData;

    await (await saved()).incrementBang("bank_balance", 0.5);
    expect((await saved()).bank_balance!.toString("F")).toBe("2.0");
    await (await saved()).decrementBang("bank_balance", 1);
    expect((await saved()).bank_balance!.toString("F")).toBe("1.0");
    await (await saved()).incrementBang("big_bank_balance");
    expect((await saved()).big_bank_balance!.toString("F")).toBe("1234567890124.45");
  });

  it("updateCounters keeps a BigDecimal change exact", async () => {
    const { id } = await NumericData.create({ bank_balance: "1.50" });
    await NumericData.updateCounters(id, { bank_balance: new BigDecimal("-0.25") as never });
    const record = (await NumericData.find(id)) as NumericData;
    expect(record.bank_balance!.toString("F")).toBe("1.25");
  });

  it.each([
    ["Symbol", Symbol.for("title")],
    ["String", "title"],
  ])("updateColumns takes a Hash with %s keys", async (_type, key) => {
    const topic = await CanonicalTopic.find(1);
    await topic.updateColumns(new Hash().set(key, "from a Hash") as never);
    expect((await CanonicalTopic.find(1)).title).toBe("from a Hash");
  });
});
