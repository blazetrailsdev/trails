import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Date as RubyDate, Time as RubyTime } from "@blazetrails/date";

function epochMs(v: unknown): number {
  if (v instanceof RubyTime) return v.toF() * 1000;
  if (v instanceof Temporal.Instant) return v.epochMilliseconds;
  throw new TypeError(`epochMs: unsupported type ${(v as object)?.constructor?.name}`);
}
function isTemporalDatetime(v: unknown): boolean {
  return v instanceof RubyTime;
}
import { describe, it, expect, beforeAll } from "vitest";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import {
  assertChanges,
  assertDifference,
  assertEmpty,
  assertNothingRaised,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";
import { ArgumentError } from "@blazetrails/activemodel";
import {
  Base,
  RecordNotFound,
  RecordInvalid,
  RecordNotSaved,
  RecordNotDestroyed,
  ActiveRecordError,
} from "../../lib/index.js";
import type { PostgreSQLAdapter } from "../../lib/connection-adapters/postgresql-adapter.js";

import { fixtures } from "../support/use-fixtures.js";
import { adapterType } from "../support/test-adapter.js";
import { adapterSupports } from "../support/supports.js";
import { ChatMessage, ChatMessageCustomPk } from "../models/chat-message.js";
import { ClothingItem, ClothingItemSized } from "../models/clothing-item.js";
import { Dashboard } from "../models/dashboard.js";
import { queryConstraints, queryConstraintsList } from "../../lib/persistence.js";
import { Topic as CanonicalTopic, TitlePrimaryKeyTopic } from "../models/topic.js";
import { Minimalistic } from "../models/minimalistic.js";
import { PostWithPrefetchedPk } from "../models/post-with-prefetched-pk.js";
import { Account } from "../models/account.js";
import { Reply, WrongReply } from "../models/reply.js";
import { Developer as CanonicalDeveloper, DeveloperCalledDavid } from "../models/developer.js";
import { Parrot, LiveParrot } from "../models/parrot.js";
import { Post as CanonicalPost, SpecialPost } from "../models/post.js";
import { CpkBook, CpkOrder, CpkBestSeller } from "../models/cpk.js";
import { Minivan } from "../models/minivan.js";
import { Aircraft } from "../models/aircraft.js";
import { Default } from "../models/default.js";
import { PkAutopopulatedByATriggerRecord } from "../models/pk-autopopulated-by-a-trigger-record.js";
import { Company, LargeClient, Client, Firm } from "../models/company.js";
import { AdminUser } from "../models/admin/user.js";
import { MissingAttributeError } from "@blazetrails/activemodel";
import { AutoId } from "../models/auto-id.js";
import { Person } from "../models/person.js";
import { sql as arelSql } from "@blazetrails/arel";
import "../models/item.js";
import "../models/car.js";
import "../models/ship.js";
import "../models/dashboard.js";

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const { self, topics, accounts, clothingItems } = fixtures([
    "topics",
    "minimalistics",
    "accounts",
    "clothingItems",
    "developers",
  ]);

  beforeAll(async () => {
    await AutoId.loadSchema();
  });

  it("populates autoincremented id pk regardless of its position in columns list", async () => {
    const autoPopulatedColumnNames = AutoId.columns()
      .filter((c: { isAutoPopulated(): boolean }) => c.isAutoPopulated())
      .map((c: { name: string }) => c.name);

    expect(autoPopulatedColumnNames.length > 1).toBeTruthy();
    expect(autoPopulatedColumnNames[0]).not.toBe(AutoId.primaryKey);

    const record = await AutoId.createBang();
    const lastId = (await AutoId.last())!.id;

    expect(lastId).not.toBeNull();
    expect((lastId as number) > 0).toBeTruthy();
    expect(lastId).toBe(record.id);
  });

  it("create", async () => {
    const topic = new Topic();
    topic.title = "New Topic";
    await topic.save();
    const reloaded = await Topic.find(topic.id);
    expect((reloaded as any).title).toBe("New Topic");
  });

  it("populates non primary key autoincremented column", async () => {
    const topic = await TitlePrimaryKeyTopic.createBang({ title: "title pk topic" });

    expect(topic.attributes["id"]).not.toBeNull();
  });

  it("save for record with only primary key", async () => {
    const m = new Minimalistic();
    await assertNothingRaised(() => m.save());
  });

  it("update!", async () => {
    Reply.validatesPresenceOf("title");
    try {
      const reply = await Reply.find(2);
      expect(reply.title).toBe("The Second Topic of the day");
      expect(reply.content).toBe("Have a nice day");

      await reply.updateBang({
        title: "The Second Topic of the day updated",
        content: "Have a nice evening",
      });
      await reply.reload();
      expect(reply.title).toBe("The Second Topic of the day updated");
      expect(reply.content).toBe("Have a nice evening");

      await reply.updateBang({ title: "The Second Topic of the day", content: "Have a nice day" });
      await reply.reload();
      expect(reply.title).toBe("The Second Topic of the day");
      expect(reply.content).toBe("Have a nice day");

      await expect(
        reply.updateBang({ title: null, content: "Have a nice evening" }),
      ).rejects.toThrow(RecordInvalid);
    } finally {
      Reply.clearValidatorsBang();
    }
  });

  it("update attribute", async () => {
    expect((await Topic.find(1)).approved).toBeFalsy();
    await (await Topic.find(1)).updateAttribute("approved", true);
    expect((await Topic.find(1)).approved).toBeTruthy();

    await (await Topic.find(1)).updateAttribute("approved", false);
    expect((await Topic.find(1)).approved).toBeFalsy();

    await (await Topic.find(1)).updateAttribute("changeApprovedBeforeSave", true);
    expect((await Topic.find(1)).approved).toBeTruthy();
  });

  it("destroy!", async () => {
    const topic = await Topic.find(1);
    expect(await topic.destroyBang()).toBe(topic);
    expect(topic.isFrozen()).toBeTruthy();
    await expect(Topic.find(topic.id)).rejects.toThrow(RecordNotFound);
  });

  it("destroyed returns boolean", async () => {
    let developer = (await CanonicalDeveloper.first())!;
    expect(developer.isDestroyed()).toBe(false);
    await developer.destroy();
    expect(developer.isDestroyed()).toBe(true);

    developer = (await CanonicalDeveloper.last())!;
    expect(developer.isDestroyed()).toBe(false);
    await developer.delete();
    expect(developer.isDestroyed()).toBe(true);
  });

  it("class level delete", async () => {
    const shouldNotBeDestroyedReply = await Reply.create({ title: "hello", content: "world" });
    await (await Topic.find(1)).replies.push(shouldNotBeDestroyedReply);

    await Topic.delete(1);
    await expect(Topic.find(1)).rejects.toThrow(RecordNotFound);
    await assertNothingRaised(() => Reply.find(shouldNotBeDestroyedReply.id));
  });

  it("delete all", async () => {
    await Topic.create({ title: "a" });
    await Topic.create({ title: "b" });
    expect((await Topic.count()) > 0).toBeTruthy();

    const count = await Topic.count();
    expect(await Topic.deleteAll()).toBe(count);
  });

  it("update after create", async () => {
    class Klass extends Topic {
      static get name() {
        return "Topic";
      }
      static {
        (this as any).afterCreate(async function (this: any) {
          await this.updateAttribute("author_name", "David");
        });
      }
    }
    const topic = new Klass();
    topic.title = "Another New Topic";
    await topic.save();

    const topicReloaded = await Topic.find(topic.id);
    expect(topicReloaded.title).toBe("Another New Topic");
    expect(topicReloaded.author_name).toBe("David");
  });

  it("update does not run sql if record has not changed", async () => {
    const topic = await Topic.create({ title: "Another New Topic" });
    await assertNoQueries(async () => {
      expect(await topic.update({ title: "Another New Topic" })).toBeTruthy();
    });
  });

  it("increment attribute", async () => {
    const a = accounts("signals37");
    expect(a.credit_limit).toBe(50);

    await a.incrementBang("credit_limit");
    await a.reload();
    expect(a.credit_limit).toBe(51);

    await a.increment("credit_limit").incrementBang("credit_limit");
    await a.reload();
    expect(a.credit_limit).toBe(53);
  });

  it("increment attribute by", async () => {
    const a = accounts("signals37");
    expect(a.credit_limit).toBe(50);

    await a.incrementBang("credit_limit", 5);
    await a.reload();
    expect(a.credit_limit).toBe(55);

    await a.increment("credit_limit", 1).incrementBang("credit_limit", 3);
    await a.reload();
    expect(a.credit_limit).toBe(59);
  });

  it("increment aliased attribute", async () => {
    const a = accounts("signals37") as any;
    expect(a.available_credit).toBe(50);

    await a.incrementBang("available_credit");
    await a.reload();
    expect(a.available_credit).toBe(51);

    await a.increment("available_credit").incrementBang("available_credit");
    await a.reload();
    expect(a.available_credit).toBe(53);
  });

  it("increment nil attribute", async () => {
    const topic = topics("first") as any;
    expect(topic.parent_id).toBeNull();
    await topic.incrementBang("parent_id");
    expect(topic.parent_id).toBe(1);
  });

  it("increment updates counter in db using offset", async () => {
    const a1 = accounts("signals37");
    const initialCredit = a1.credit_limit;
    const a2 = await Account.find(a1.id);
    await a1.incrementBang("credit_limit");
    await a2.incrementBang("credit_limit");
    await a1.reload();
    expect(a1.credit_limit).toBe(initialCredit + 2);
  });

  it("decrement attribute", async () => {
    const a = accounts("signals37");
    expect(a.credit_limit).toBe(50);

    await a.decrementBang("credit_limit");
    await a.reload();
    expect(a.credit_limit).toBe(49);

    await a.decrement("credit_limit").decrementBang("credit_limit");
    await a.reload();
    expect(a.credit_limit).toBe(47);
  });

  it("decrement attribute by", async () => {
    const a = accounts("signals37");
    expect(a.credit_limit).toBe(50);

    await a.decrementBang("credit_limit", 5);
    await a.reload();
    expect(a.credit_limit).toBe(45);

    await a.decrement("credit_limit", 1).decrementBang("credit_limit", 3);
    await a.reload();
    expect(a.credit_limit).toBe(41);
  });

  it("save with duping of destroyed object", async () => {
    const developer = (await CanonicalDeveloper.first())!;
    await developer.destroy();
    const newDeveloper = developer.dup();
    await newDeveloper.save();
    expect(newDeveloper.isPersisted()).toBeTruthy();
    expect(newDeveloper.isDestroyed()).toBeFalsy();
  });

  it("find raises record not found exception", async () => {
    await expect(Topic.find(999)).rejects.toThrow(RecordNotFound);
  });

  it("becomes", async () => {
    const t = topics("first");
    expect(t.becomes(Reply)).toBeInstanceOf(Reply);
    expect(t.becomes(Reply).title).toBe("The First Topic");
  });

  it("update attribute for aborted callback!", async () => {
    class Klass extends Topic {
      static name = "Topic";
      static {
        this.beforeUpdate(() => kernelThrow(":abort"));
      }
    }
    const t = await Klass.create({ title: "New Topic", author_name: "Not David" });

    await expect((t as any).updateAttributeBang("title", "super_title")).rejects.toThrow(
      RecordNotSaved,
    );

    const tReloaded = await Topic.find((t as any).id);
    expect((tReloaded as any).title).toBe("New Topic");
  });

  it("becomes default sti subclass", async () => {
    const adapter = (await Topic.leaseConnection()) as any;
    const originalType = (Topic as any).columnsHash()["type"].default;
    try {
      await adapter.changeColumnDefault("topics", "type", { from: originalType, to: "Reply" });
      await Topic.resetColumnInformation();

      const reply = topics("second");
      expect(reply).toBeInstanceOf(Reply);

      const topic = reply.becomes(Topic);
      expect(topic).toBeInstanceOf(Topic);
    } finally {
      await adapter.changeColumnDefault("topics", "type", { from: "Reply", to: originalType });
      await Topic.resetColumnInformation();
    }
  });

  it("reset column information resets children", async () => {
    const adapter = (await Topic.leaseConnection()) as any;
    class Child extends Topic {}
    new Child();

    try {
      await adapter.addColumn("topics", "foo", "string");
      await Topic.resetColumnInformation();

      const child = new Child();
      expect("foo" in child).toBeTruthy();
      expect(typeof (child as any).fooChanged === "function").toBeTruthy();
      expect((new Child({ foo: "bar" }) as any).foo).toBe("bar");
    } finally {
      await adapter.removeColumn("topics", "foo");
      await Topic.resetColumnInformation();
    }
  });

  it("class level update without ids", async () => {
    const topics = await Topic.all();
    expect(topics.length).toBe(5);
    for (const topic of topics) {
      expect(topic.content).not.toBe("updated");
    }

    const updated = await Topic.update({ content: "updated" });
    expect(updated.length).toBe(5);
    for (const topic of updated) {
      expect(topic.content).toBe("updated");
    }
  });

  it("update many", async () => {
    const topicData = [
      [1, { content: "1 updated" }],
      [2, { content: "2 updated" }],
    ] as const;
    const updated = await Topic.update(
      topicData.map(([id]) => id),
      topicData.map(([, attrs]) => attrs),
    );

    expect(updated.map((t) => Number(t.id))).toEqual([1, 2]);
    expect((await Topic.find(1)).content).toBe("1 updated");
    expect((await Topic.find(2)).content).toBe("2 updated");
  });

  it("update uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await (clothingItem as any).update({ description: "Lovely green t-shirt" });
    });
    const sql = sqls.find((s) => /^UPDATE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("destroy uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await (clothingItem as any).destroy();
    });
    const sql = sqls.find((s) => /^DELETE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("delete uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await (clothingItem as any).delete();
    });
    const sql = sqls.find((s) => /^DELETE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("save uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    clothingItem.description = "Lovely green t-shirt";
    const sqls = await self().captureSql({}, async () => {
      await clothingItem.save();
    });
    const sql = sqls.find((s) => /^UPDATE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("reload uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await clothingItem.reload();
    });
    const sql = sqls.find((s) => /^SELECT/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("update attribute uses query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    const sqls = await self().captureSql({}, async () => {
      await clothingItem.updateAttribute("description", "Lovely green t-shirt");
    });
    const sql = sqls.find((s) => /^UPDATE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);
  });

  it("it is possible to update parts of the query constraints config", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    clothingItem.color = "blue";
    clothingItem.description = "Now it's a blue t-shirt";
    const sqls = await self().captureSql({}, async () => {
      await clothingItem.save();
    });
    const sql = sqls.find((s) => /^UPDATE/.test(s.trimStart())) ?? "";
    expect(sql).toMatch(/WHERE .*clothing_type/);
    expect(sql).toMatch(/WHERE .*color/);

    const found = await ClothingItem.findBy({ id: clothingItem.id });
    expect((found as any).color).toBe("blue");
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const Post = CanonicalPost;
  const { topics } = fixtures(["topics", "developers", "parrots", "posts"]);

  it("raises error when validations failed", async () => {
    await expect(CanonicalDeveloper.updateBang({ salary: 1_000_000 })).rejects.toThrow(
      RecordInvalid,
    );
  });

  it("returns object even if validations failed", async () => {
    const all = await CanonicalDeveloper.all();
    const result = await CanonicalDeveloper.update({ salary: 1_000_000 });
    expect(result.map((d) => d.id)).toEqual(all.map((d) => d.id));
  });

  it("class level update is affected by scoping", async () => {
    const topicData: Record<number, { content: string }> = {
      1: { content: "1 updated" },
      2: { content: "2 updated" },
    };

    await expect(
      Topic.where("1=0").scoping(async () => Topic.update([1, 2], [topicData[1], topicData[2]])),
    ).rejects.toThrow(RecordNotFound);

    expect((await Topic.find(1)).content).not.toBe("1 updated");
    expect((await Topic.find(2)).content).not.toBe("2 updated");
  });

  it("save touch false", async () => {
    const parrot = await Parrot.createBang({
      name: "Bob",
      created_at: RubyTime.utc(2003, 7, 15, 14, 28, 11, 223000),
      updated_at: RubyTime.utc(2003, 7, 15, 14, 28, 11, 223000),
    });

    const createdAt = parrot.created_at;
    const updatedAt = parrot.updated_at;

    parrot.name = "Barb";
    await parrot.saveBang({ touch: false });
    expect(parrot.created_at).toEqual(createdAt);
    expect(parrot.updated_at).toEqual(updatedAt);
  });

  it("increment with no arg", async () => {
    const topic = topics("first");
    await expect((topic as any).incrementBang()).rejects.toThrow();
  });

  it("increment new record", async () => {
    const topic = new Topic();

    await assertNoQueries({}, async () => {
      await assertRaises([ActiveRecordError], {}, () => topic.incrementBang("replies_count"));
    });
  });

  it("increment destroyed record", async () => {
    const topic = topics("first");
    await topic.destroy();

    await assertNoQueries({}, async () => {
      await assertRaises([ActiveRecordError], {}, () => topic.incrementBang("replies_count"));
    });
  });

  it("reload removes custom selects", async () => {
    const post = await Post.select("posts.*, 1 as wibble").lastBang();

    expect(Number(post.readAttribute("wibble"))).toBe(1);
    await post.reload();
    expect(post.readAttribute("wibble")).toBeNull();
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const { topics } = fixtures(["topics", "companies"]);

  it("build", () => {
    const topic = Topic.build({ title: "New Topic" });
    expect(topic.title).toBe("New Topic");
    expect(topic.isPersisted()).toBeFalsy();
  });

  it("build many", () => {
    const built = Topic.build([{ title: "first" }, { title: "second" }]);
    expect(built.map((t) => t.title)).toEqual(["first", "second"]);
    built.forEach((t) => expect(t.isPersisted()).toBeFalsy());
  });

  it("save null string attributes", async () => {
    const topic = await Topic.find(1);
    await topic.assignAttributes({ title: "null", author_name: "null" });
    await topic.saveBang();
    await topic.reload();
    expect(topic.title).toBe("null");
    expect(topic.author_name).toBe("null");
  });

  it("save nil string attributes", async () => {
    const topic = await Topic.find(1);
    (topic as any).title = null;
    await topic.saveBang();
    await topic.reload();
    expect(topic.title).toBeNull();
  });

  it("create many", async () => {
    const created = await Topic.create([{ title: "first" }, { title: "second" }]);
    expect(created.length).toBe(2);
    expect(created[0].title).toBe("first");
  });

  it("delete many", async () => {
    const originalCount = await Topic.count();
    await Topic.delete([1, 2]);
    expect(await Topic.count()).toBe(originalCount - 2);
  });

  it("update many with duplicated ids", async () => {
    const updated = await Topic.update(
      [1, 1, 2],
      [{ content: "1 duplicated" }, { content: "1 updated" }, { content: "2 updated" }],
    );
    expect(updated.map((t) => Number(t.id))).toEqual([1, 1, 2]);
    expect((await Topic.find(1)).content).toBe("1 updated");
    expect((await Topic.find(2)).content).toBe("2 updated");
  });

  it("update many with invalid id", async () => {
    await expect(
      Topic.update([1, 2, 99999], [{ content: "1 updated" }, { content: "2 updated" }, {}]),
    ).rejects.toThrow(RecordNotFound);
    expect((await Topic.find(1)).content).not.toBe("1 updated");
    expect((await Topic.find(2)).content).not.toBe("2 updated");
  });

  it("update many with active record base object", async () => {
    const promise = (Topic as any).update(topics("first"), { content: "1 updated" });
    await expect(promise).rejects.toThrow(ArgumentError);
    const error = await promise.catch((e: Error) => e);
    expect(error.message).toBe(
      "You are passing an instance of ActiveRecord::Base to `update`. " +
        "Please pass the id of the object by calling `.id`.",
    );

    expect((await Topic.first())!.content).not.toBe("1 updated");
  });

  it("update many with array of active record base objects", async () => {
    const promise = (Topic as any).update([topics("first"), topics("second")], {
      content: "updated",
    });
    await expect(promise).rejects.toThrow(ArgumentError);
    const error = await promise.catch((e: Error) => e);
    expect(error.message).toBe(
      "You are passing an array of ActiveRecord::Base instances to `update`. " +
        "Please pass the ids of the objects by calling `pluck(:id)` or `map(&:id)`.",
    );

    expect((await Topic.first())!.content).not.toBe("updated");
    expect((await Topic.second())!.content).not.toBe("updated");
  });

  it("update many with duplicated ids!", async () => {
    const updated = await Topic.updateBang(
      [1, 1, 2],
      [{ content: "1 duplicated" }, { content: "1 updated" }, { content: "2 updated" }],
    );
    expect(updated.map((t: any) => Number(t.id))).toEqual([1, 1, 2]);
    expect((await Topic.find(1)).content).toBe("1 updated");
    expect((await Topic.find(2)).content).toBe("2 updated");
  });

  it("update many with invalid id!", async () => {
    await expect(
      Topic.updateBang([1, 2, 99999], [{ content: "1 updated" }, { content: "2 updated" }, {}]),
    ).rejects.toThrow(RecordNotFound);
    expect((await Topic.find(1)).content).not.toBe("1 updated");
    expect((await Topic.find(2)).content).not.toBe("2 updated");
  });

  it("update many with active record base object!", async () => {
    const promise = (Topic as any).updateBang(topics("first"), { content: "1 updated" });
    await expect(promise).rejects.toThrow(ArgumentError);
    const error = await promise.catch((e: Error) => e);
    expect(error.message).toBe(
      "You are passing an instance of ActiveRecord::Base to `update!`. " +
        "Please pass the id of the object by calling `.id`.",
    );

    expect((await Topic.first())!.content).not.toBe("1 updated");
  });

  it("update many with array of active record base objects!", async () => {
    const promise = (Topic as any).updateBang([topics("first"), topics("second")], {
      content: "updated",
    });
    await expect(promise).rejects.toThrow(ArgumentError);
    const error = await promise.catch((e: Error) => e);
    expect(error.message).toBe(
      "You are passing an array of ActiveRecord::Base instances to `update!`. " +
        "Please pass the ids of the objects by calling `pluck(:id)` or `map(&:id)`.",
    );

    expect((await Topic.first())!.content).not.toBe("updated");
    expect((await Topic.second())!.content).not.toBe("updated");
  });

  it("update object", async () => {
    const topic = new Topic();
    topic.title = "Another New Topic";
    (topic as any).written_on = "2003-12-12 23:23:00";
    await topic.save();
    const topicReloaded = await Topic.find(topic.id);
    expect(topicReloaded.title).toBe("Another New Topic");

    topicReloaded.title = "Updated topic";
    await topicReloaded.save();

    const topicReloadedAgain = await Topic.find(topic.id);
    expect(topicReloadedAgain.title).toBe("Updated topic");
  });

  it("update all", async () => {
    const updateAll = (u: unknown) => (Topic as any).updateAll(u) as Promise<number>;
    expect(await updateAll("content = 'bulk updated!'")).toBe(await Topic.count());
    expect((await Topic.find(1)).content).toBe("bulk updated!");
    expect((await Topic.find(2)).content).toBe("bulk updated!");

    expect(await updateAll(["content = ?", "bulk updated again!"])).toBe(await Topic.count());
    expect((await Topic.find(1)).content).toBe("bulk updated again!");
    expect((await Topic.find(2)).content).toBe("bulk updated again!");

    expect(await updateAll(["content = ?", null])).toBe(await Topic.count());
    expect((await Topic.find(1)).content).toBeNull();
  });

  it("update all with hash", async () => {
    expect((await Topic.find(1)).last_read).not.toBeNull();
    expect(await Topic.updateAll({ content: "bulk updated with hash!", last_read: null })).toBe(
      await Topic.count(),
    );
    expect((await Topic.find(1)).content).toBe("bulk updated with hash!");
    expect((await Topic.find(2)).content).toBe("bulk updated with hash!");
    expect((await Topic.find(1)).last_read).toBeNull();
    expect((await Topic.find(2)).last_read).toBeNull();
  });

  it("update column with one changed and one updated", async () => {
    const t = (await Topic.order("id").limit(1).first())! as any;
    const authorName = t.author_name;
    t.author_name = "John";
    await t.updateColumn("title", "super_title");
    expect(t.author_name).toBe("John");
    expect(t.title).toBe("super_title");
    expect(t.isChanged).toBeTruthy();
    expect(t.attributeChanged("author_name")).toBeTruthy();

    await t.reload();
    expect(t.author_name).toBe(authorName);
    expect(t.title).toBe("super_title");
  });

  it("update columns with one changed and one updated", async () => {
    const t = (await Topic.order("id").limit(1).first())! as any;
    const authorName = t.author_name;
    t.author_name = "John";
    await t.updateColumns({ title: "super_title" });
    expect(t.author_name).toBe("John");
    expect(t.title).toBe("super_title");
    expect(t.isChanged).toBeTruthy();
    expect(t.attributeChanged("author_name")).toBeTruthy();

    await t.reload();
    expect(t.author_name).toBe(authorName);
    expect(t.title).toBe("super_title");
  });

  it("increment with touch updates timestamps", async () => {
    const topic = topics("first");
    expect(topic.replies_count).toBe(1);
    const previouslyUpdatedAt = topic.updated_at;
    travel(1);
    try {
      await topic.incrementBang("replies_count", { touch: true });
    } finally {
      travelBack();
    }
    await topic.reload();
    expect(topic.replies_count).toBe(2);
    expect(epochMs(topic.updated_at)).toBeGreaterThan(epochMs(previouslyUpdatedAt));
  });

  it("becomes includes errors", async () => {
    const company = new Company({ name: null });
    expect(await company.isValid()).toBeFalsy();
    const originalErrors = company.errors;
    const client = company.becomes(Client);
    expect(client.errors.attributeNames).toEqual(originalErrors.attributeNames);
  });

  it("create columns not equal attributes", async () => {
    let topic = Topic.instantiate({
      title: "Another New Topic",
      does_not_exist: "test",
    });
    topic = topic.dup();
    await assertNothingRaised(() => topic.save());
    expect(topic.isPersisted()).toBeTruthy();
    expect((await topic.reload()).title).toBe("Another New Topic");
  });
});

describe("PersistenceTest", () => {
  fixtures(["companies"]);

  it("delete new record", async () => {
    const client = new Client({ name: "37signals" });
    await client.delete();
    expect(client.isFrozen()).toBeTruthy();
    expect(await client.save()).toBeFalsy();
    await expect(client.saveBang()).rejects.toThrow(RecordNotSaved);
    expect(client.isFrozen()).toBeTruthy();
    expect(() => client.writeAttribute("name", "something else")).toThrow();
  });

  it("destroy new record", async () => {
    const client = new Client({ name: "37signals" });
    await client.destroy();
    expect(client.isFrozen()).toBeTruthy();
    expect(await client.save()).toBeFalsy();
    await expect(client.saveBang()).rejects.toThrow(RecordNotSaved);
    expect(client.isFrozen()).toBeTruthy();
    expect(() => client.writeAttribute("name", "something else")).toThrow();
  });

  it("destroy record with associations", async () => {
    const client = await Client.find(3);
    await client.destroy();
    expect(client.isFrozen()).toBeTruthy();
    expect(await client.firm).toBeInstanceOf(Firm);
    expect(await client.save()).toBeFalsy();
    await expect(client.saveBang()).rejects.toThrow(RecordNotSaved);
    expect(client.isFrozen()).toBeTruthy();
    expect(() => client.writeAttribute("name", "something else")).toThrow();
  });

  it("delete record with associations", async () => {
    const client = await Client.find(3);
    await client.delete();
    expect(client.isFrozen()).toBeTruthy();
    expect(await client.firm).toBeInstanceOf(Firm);
    expect(await client.save()).toBeFalsy();
    await expect(client.saveBang()).rejects.toThrow(RecordNotSaved);
    expect(client.isFrozen()).toBeTruthy();
    expect(() => client.writeAttribute("name", "something else")).toThrow();
  });
});

describe("PersistenceTest", () => {
  fixtures(["posts", "authors"]);

  it("instantiate creates a new instance", () => {
    const post = CanonicalPost.instantiate({
      title: "appropriate documentation",
      type: "SpecialPost",
    });
    expect(post.title).toBe("appropriate documentation");
    expect(post).toBeInstanceOf(SpecialPost);
    expect(() => (post as any).body).toThrow(MissingAttributeError);
  });
});

describe("PersistenceTest", () => {
  fixtures(["parrots"]);

  it("create with custom timestamps", async () => {
    const customDatetime = RubyTime.utc(2026, 1, 1);
    for (const attr of ["created_at", "created_on", "updated_at", "updated_on"]) {
      const parrot = await LiveParrot.create({ name: "colombian", [attr]: customDatetime });
      expect(Math.floor(epochMs(parrot.readAttribute(attr) as RubyTime) / 1000)).toBe(
        Math.floor(epochMs(customDatetime) / 1000),
      );
    }
  });
});

describe("PersistenceTest", () => {
  fixtures(["admin/users"]);

  it("becomes errors base", () => {
    class ChildUser extends AdminUser {
      static {
        this.storeAccessor("settings", "foo");
      }
    }
    const admin = new AdminUser();
    admin.errors.add("token", ":invalid");
    const child = admin.becomes(ChildUser);
    expect(child.errors.attributeNames).toEqual([":token"]);
    expect(() => child.errors.add("foo", ":invalid")).not.toThrow();
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const Developer = CanonicalDeveloper;
  const { topics } = fixtures(["topics", "minivans", "developers"]);

  it("update column should not modify updated at", async () => {
    const developer = await Developer.find(1);
    const prevMonth = RubyTime.utc(2026, 5, 25, 12);
    await developer.updateColumn("updated_at", prevMonth);
    expect(epochMs(developer.readAttribute("updated_at"))).toBe(epochMs(prevMonth));
    await developer.updateColumn("salary", 80001);
    expect(epochMs(developer.readAttribute("updated_at"))).toBe(epochMs(prevMonth));
    await developer.reload();
    expect(Math.floor(epochMs(developer.readAttribute("updated_at")) / 1000)).toBe(
      Math.floor(epochMs(prevMonth) / 1000),
    );
  });

  it("update parameters", async () => {
    const topic = await Topic.find(1);
    await expect(topic.update({})).resolves.not.toThrow();

    await expect(topic.update(null as any)).rejects.toThrow(ArgumentError);
  });

  it("update sti type", async () => {
    expect(topics("second")).toBeInstanceOf(Reply);
    const topic = topics("second").becomesBang(Topic);
    expect(topic).toBeInstanceOf(Topic);
    await topic.saveBang();
    expect(await Topic.find(topic.id)).toBeInstanceOf(Topic);
  });

  it("delete isnt affected by scoping", async () => {
    const topic = await Topic.find(1);
    await assertDifference(
      () => Topic.count(),
      -1,
      null,
      async () => {
        await Topic.where("1=0").scoping(() => topic.delete());
      },
    );
  });

  it("update column with model having primary key other than id", async () => {
    const minivan = await Minivan.find("m1");
    const newName = "sebavan";
    await minivan.updateColumn("name", newName);
    expect(minivan.readAttribute("name")).toBe(newName);
  });

  it("duped becomes persists changes from the original", async () => {
    const original = topics("first");
    const copy = original.dup().becomes(Reply);
    await copy.saveBang();
    expect((await Topic.find(copy.id)).title).toBe("The First Topic");
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const { topics } = fixtures(["topics"]);

  it("delete", async () => {
    const topic = await Topic.find(1);
    expect(await topic.delete()).toBe(topic);
    expect(topic.isFrozen()).toBeTruthy();
    await expect(Topic.find((topic as any).id)).rejects.toThrow(RecordNotFound);
  });

  it("destroy raises record not found exception", async () => {
    await expect(Topic.destroy(99999)).rejects.toThrow(RecordNotFound);
  });

  it("increment with touch an attribute updates timestamps", async () => {
    const topic = topics("first");
    expect(topic.replies_count).toBe(1);
    const previouslyUpdatedAt = topic.updated_at;
    const previouslyWrittenOn = topic.written_on;
    travel(1);
    try {
      await topic.incrementBang("replies_count", { touch: "written_on" });
    } finally {
      travelBack();
    }
    await topic.reload();
    expect(topic.replies_count).toBe(2);
    expect(epochMs(topic.updated_at)).toBeGreaterThan(epochMs(previouslyUpdatedAt));
    expect(epochMs(topic.written_on)).toBeGreaterThan(epochMs(previouslyWrittenOn));
  });

  it("decrement with touch updates timestamps", async () => {
    const topic = topics("first");
    expect(topic.replies_count).toBe(1);
    const previouslyUpdatedAt = topic.updated_at;
    travel(1);
    try {
      await topic.decrementBang("replies_count", { touch: true });
    } finally {
      travelBack();
    }
    await topic.reload();
    expect(topic.replies_count).toBe(0);
    expect(epochMs(topic.updated_at)).toBeGreaterThan(epochMs(previouslyUpdatedAt));
  });

  it("update attribute with one updated!", async () => {
    const t = (await Topic.first())!;
    await t.updateAttributeBang("title", "super_title");
    expect(t.title).toBe("super_title");
    expect(t.isChanged).toBeFalsy();
    expect(t.attributeChanged("title")).toBeFalsy();
    expect(t.attributeChange("title")).toBeNull();

    await t.reload();
    expect(t.title).toBe("super_title");
  });

  it("build through factory with block", () => {
    const topic = Topic.build({ title: "New Topic" }, (t: any) => {
      t.author_name = "David";
    });
    expect(topic.title).toBe("New Topic");
    expect(topic.author_name).toBe("David");
    expect(topic.isPersisted()).toBeFalsy();
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const { topics, people } = fixtures(["topics", "people", "cars"]);

  it("decrement with touch an attribute updates timestamps", async () => {
    const topic = topics("first");
    expect(topic.replies_count).toBe(1);
    const previouslyUpdatedAt = topic.updated_at;
    const previouslyWrittenOn = topic.written_on;
    travel(1);
    try {
      await topic.decrementBang("replies_count", { touch: "written_on" });
    } finally {
      travelBack();
    }
    await topic.reload();
    expect(topic.replies_count).toBe(0);
    expect(epochMs(topic.updated_at)).toBeGreaterThan(epochMs(previouslyUpdatedAt));
    expect(epochMs(topic.written_on)).toBeGreaterThan(epochMs(previouslyWrittenOn));
  });

  it("create through factory with block", async () => {
    const topic = await CanonicalTopic.create({ title: "New Topic" }, (t: any) => {
      t.author_name = "David";
    });
    expect(topic.title).toBe("New Topic");
    expect(topic.author_name).toBe("David");
  });

  it("create many through factory with block", async () => {
    const created = await CanonicalTopic.create(
      [{ title: "first" }, { title: "second" }],
      (t: any) => {
        t.author_name = "David";
      },
    );
    expect(created.length).toBe(2);
    const topic1 = await CanonicalTopic.find(created[0].id);
    const topic2 = await CanonicalTopic.find(created[1].id);
    expect(topic1.title).toBe("first");
    expect(topic1.author_name).toBe("David");
    expect(topic2.title).toBe("second");
    expect(topic2.author_name).toBe("David");
  });

  it("update all with custom sql as value", async () => {
    const person = people("michael") as any;
    await person.updateBang({ cars_count: 0 });

    await Person.updateAll({
      cars_count: arelSql("select count(*) from cars where cars.person_id = people.id"),
    });
    await person.reload();
    expect(person.cars_count).toBe(1);
  });
});

describe("PersistenceTest", () => {
  const { topics, minimalistics } = fixtures(["topics", "companies", "minimalistics"]);

  const Topic = CanonicalTopic;

  it("update columns changing id", async () => {
    const topic = await Topic.find(1);
    await topic.updateColumns({ id: 123 });
    expect(Number(topic.id)).toBe(123);
    await topic.reload();
    expect(Number(topic.id)).toBe(123);
  });

  it("update", async () => {
    const topic = await Topic.find(1);
    expect(topic.approved).toBeFalsy();
    expect(topic.title).toBe("The First Topic");

    await topic.update({ approved: true, title: "The First Topic Updated" });
    await topic.reload();
    expect(topic.approved).toBeTruthy();
    expect(topic.title).toBe("The First Topic Updated");

    await topic.update({ approved: false, title: "The First Topic" });
    await topic.reload();
    expect(topic.approved).toBeFalsy();
    expect(topic.title).toBe("The First Topic");

    const promise = topic.update({ id: 3, title: "Hm is it possible?" });
    await expect(promise).rejects.toThrow();
    const error = (await promise.catch((e: Error) => e)) as Error;
    expect((error as any).cause).not.toBeNull();
    expect((await Topic.find(3)).title).not.toBe("Hm is it possible?");

    await topic.update({ id: 1234 });
    await expect(topic.reload()).resolves.not.toThrow();
    expect(topic.title).toBe((await Topic.find(1234)).title);
  });

  it("populates non primary key autoincremented column for a cpk model", async () => {
    const order = await CpkOrder.create({ shop_id: 111222 });
    const [_shopId, orderId] = order.id as [number, number];
    expect(orderId).not.toBeNull();
  });

  it("update many!", async () => {
    const updated = await Topic.updateBang(
      [1, 2],
      [{ content: "1 updated" }, { content: "2 updated" }],
    );

    expect(updated.map((t: any) => Number(t.id))).toEqual([1, 2]);
    expect((await Topic.find(1)).content).toBe("1 updated");
    expect((await Topic.find(2)).content).toBe("2 updated");
  });

  it("class level update without ids!", async () => {
    const topics = await Topic.all();
    expect(topics.length).toBe(5);
    for (const topic of topics) {
      expect(topic.content).not.toBe("updated");
    }

    const updated = await Topic.updateBang({ content: "updated" });
    expect(updated.length).toBe(5);
    for (const topic of updated) {
      expect(topic.content).toBe("updated");
    }
  });

  it("class level update is affected by scoping!", async () => {
    await expect(
      Topic.where("1=0").scoping(async () =>
        Topic.updateBang([1, 2], [{ content: "1 updated" }, { content: "2 updated" }]),
      ),
    ).rejects.toThrow(RecordNotFound);

    expect((await Topic.find(1)).content).not.toBe("1 updated");
    expect((await Topic.find(2)).content).not.toBe("2 updated");
  });

  it("destroy many", async () => {
    const clients = (await Client.find([2, 3])) as Client[];

    await assertDifference(
      () => Client.count(),
      -2,
      null,
      async () => {
        const destroyed = (await Client.destroy([2, 3])) as Client[];
        expect(destroyed.map((c) => c.id)).toEqual(clients.map((c) => c.id));
        expect(destroyed.every((c) => c.isFrozen())).toBeTruthy();
      },
    );
  });

  it("destroy many with invalid id", async () => {
    const clients = await Client.find([2, 3]);

    await expect(Client.destroy([2, 3, 99999])).rejects.toThrow(RecordNotFound);

    expect(await Client.find([2, 3])).toEqual(clients);
  });

  it("create prefetched pk", async () => {
    const post: any = await PostWithPrefetchedPk.createBang({
      title: "New Message",
      body: "New Body",
    });
    expect(Number(post.id)).toBe(123456);
  });

  it("build many through factory with block", () => {
    const topicList = Topic.build([{ title: "first" }, { title: "second" }], (t: any) => {
      t.author_name = "David";
    });
    expect(topicList.length).toBe(2);
    topicList.forEach((t: any) => expect(t.isPersisted()).toBeFalsy());
    const [t1, t2] = topicList as any[];
    expect(t1.title).toBe("first");
    expect(t1.author_name).toBe("David");
    expect(t2.title).toBe("second");
    expect(t2.author_name).toBe("David");
  });

  it("save for record with only primary key that is provided", async () => {
    await expect(Minimalistic.createBang({ id: 2 })).resolves.not.toThrow();
  });

  it("update columns not equal attributes", async () => {
    const topic = new Topic();
    (topic as any).title = "Still another topic";
    await topic.save();

    const topicReloaded = Topic.instantiate({
      ...topic.attributes,
      does_not_exist: "test",
    }) as any;
    topicReloaded.title = "A New Topic";
    await assertNothingRaised(() => topicReloaded.save());
    expect(topicReloaded.isPersisted()).toBeTruthy();
    expect((await topicReloaded.reload()).title).toBe("A New Topic");
  });

  it("update for record with only primary key", async () => {
    const minimalistic = minimalistics("first");
    await assertNothingRaised(() => minimalistic.save());
  });

  it("update attribute after update", async () => {
    class Klass extends Topic {
      static get name() {
        return "Topic";
      }
      static {
        (this as any).afterUpdate(
          async function (this: any) {
            await this.updateAuthor();
          },
          { if: (record: any) => record.isSavedChangeToTitle() },
        );
      }
      async updateAuthor() {
        await this.updateAttribute("author_name", "David");
      }
    }
    const topic = await Klass.create({ title: "New Topic" });
    await topic.update({ title: "Another Topic" });

    const topicReloaded = await Topic.find(topic.id);
    expect(topicReloaded.title).toBe("Another Topic");
    expect(topicReloaded.author_name).toBe("David");
  });

  it("update attribute does not run sql if attribute is not changed", async () => {
    const topic = await Topic.create({ title: "Another New Topic" });
    await assertNoQueries(async () => {
      expect(await topic.updateAttribute("title", "Another New Topic")).toBeTruthy();
    });
  });

  it("update raises record not found exception", async () => {
    await expect(Topic.update(99999, { title: "x" })).rejects.toThrow();
  });

  it("update attribute with one updated", async () => {
    const t = (await Topic.first())!;
    await t.updateAttribute("title", "super_title");
    expect(t.title).toBe("super_title");
    expect(t.isChanged).toBeFalsy();
    expect(t.attributeChanged("title")).toBeFalsy();
    expect(t.attributeChange("title")).toBeNull();

    await t.reload();
    expect(t.title).toBe("super_title");
  });

  it("update attribute for updated at on", async () => {
    const developer = await CanonicalDeveloper.find(1);
    const prevMonth = RubyTime.utc(2026, 5, 25, 12);

    await developer.updateAttribute("updated_at", prevMonth);
    expect(epochMs(developer.updated_at)).toBe(epochMs(prevMonth));

    await developer.updateAttribute("salary", 80001);
    expect(epochMs(developer.updated_at)).not.toBe(epochMs(prevMonth));

    await developer.reload();
    expect(epochMs(developer.updated_at)).not.toBe(epochMs(prevMonth));
  });

  it("update attribute!", async () => {
    expect((await Topic.find(1)).approved).toBeFalsy();
    await (await Topic.find(1)).updateAttributeBang("approved", true);
    expect((await Topic.find(1)).approved).toBeTruthy();

    await (await Topic.find(1)).updateAttributeBang("approved", false);
    expect((await Topic.find(1)).approved).toBeFalsy();

    await (await Topic.find(1)).updateAttributeBang("changeApprovedBeforeSave", true);
    expect((await Topic.find(1)).approved).toBeTruthy();
  });

  it("update attribute for updated at on!", async () => {
    const developer = await CanonicalDeveloper.find(1);
    const prevMonth = RubyTime.utc(2026, 5, 25, 12);

    await developer.updateAttributeBang("updated_at", prevMonth);
    expect(epochMs(developer.updated_at)).toBe(epochMs(prevMonth));

    await developer.updateAttributeBang("salary", 80001);
    expect(epochMs(developer.updated_at)).not.toBe(epochMs(prevMonth));

    await developer.reload();
    expect(epochMs(developer.updated_at)).not.toBe(epochMs(prevMonth));
  });

  it("update columns should not leave the object dirty", async () => {
    const t = await Topic.create({ title: "old" });
    t.title = "dirty";
    expect(t.isChanged).toBe(true);
    await t.updateColumns({ title: "clean" });
    expect(t.isChanged).toBe(false);
  });

  it("update columns returns boolean", async () => {
    const t = await Topic.create({ title: "old" });
    expect(await t.updateColumns({ title: "new" })).toBe(true);
  });

  it("class level destroy", async () => {
    const shouldBeDestroyedReply = await Reply.create({ title: "hello", content: "world" });
    await (await Topic.find(1)).replies.push(shouldBeDestroyedReply);

    const topic = (await Topic.destroy(1)) as InstanceType<typeof Topic>;
    expect(topic.isDestroyed()).toBeTruthy();

    await expect(Topic.find(1)).rejects.toThrow(RecordNotFound);
    await expect(Reply.find(shouldBeDestroyedReply.id)).rejects.toThrow(RecordNotFound);
  });

  it("class level destroy is affected by scoping", async () => {
    const shouldNotBeDestroyedReply = await Reply.create({ title: "hello", content: "world" });
    await (await Topic.find(1)).replies.push(shouldNotBeDestroyedReply);

    await expect(Topic.where("1=0").scoping(async () => Topic.destroy(1))).rejects.toThrow(
      RecordNotFound,
    );

    await assertNothingRaised(() => Topic.find(1));
    await assertNothingRaised(() => Reply.find(shouldNotBeDestroyedReply.id));
  });

  it("class level delete with invalid ids", async () => {
    await assertNoQueries(async () => {
      expect(await Topic.delete(null as any)).toBe(0);
      expect(await Topic.delete([])).toBe(0);
    });

    await assertDifference(
      () => Topic.count(),
      -1,
      null,
      async () => {
        expect(await Topic.delete(topics("first").id)).toBe(1);
      },
    );
  });

  it("class level delete is affected by scoping", async () => {
    const shouldNotBeDestroyedReply = await Reply.create({ title: "hello", content: "world" });
    await (await Topic.find(1)).replies.push(shouldNotBeDestroyedReply);

    await Topic.where("1=0").scoping(async () => Topic.delete(1));
    await assertNothingRaised(() => Topic.find(1));
    await assertNothingRaised(() => Reply.find(shouldNotBeDestroyedReply.id));
  });

  describe("QueryConstraintsTest", () => {
    it("primary key stays the same", async () => {
      const t = await Topic.create({ title: "test" });
      const id = t.id;
      t.title = "updated";
      await t.save();
      expect(t.id).toBe(id);
    });
  });
});
describe("PersistenceTest", () => {
  fixtures(["topics", "posts", "authors"]);
  const Topic = CanonicalTopic;
  const Post = CanonicalPost;

  it("save destroyed object", async () => {
    const topic = await Topic.create({ title: "New Topic" });
    await topic.destroyBang();

    const promise = topic.saveBang();
    await expect(promise).rejects.toThrow(RecordNotSaved);
    const error = await promise.catch((e: Error) => e);

    expect((error as Error).message).toBe("Failed to save the record");
  });

  it("delete doesnt run callbacks", async () => {
    await (await Topic.find(1)).delete();
    expect(await Topic.find(2)).not.toBeNull();
  });

  it("destroy", async () => {
    const topic = await Topic.find(1);
    expect(await topic.destroy()).toBe(topic);
    expect(topic.isFrozen()).toBeTruthy();
    await expect(Topic.find((topic as any).id)).rejects.toThrow(RecordNotFound);
  });

  it("find via reload", async () => {
    const post = new Post();
    expect(post.isNewRecord()).toBeTruthy();

    (post as any).id = 1;
    await post.reload();

    expect((post as any).title).toBe("Welcome to the weblog");
    expect(post.isNewRecord()).toBeFalsy();
  });
});

describe("PersistenceTest", () => {
  fixtures(["topics", "developers"]);
  const Topic = CanonicalTopic;

  it("update column", async () => {
    const topic = await Topic.find(1);
    await topic.updateColumn("approved", true);
    expect(topic.approved).toBeTruthy();
    await topic.reload();
    expect(topic.approved).toBeTruthy();

    await topic.updateColumn("approved", false);
    expect(topic.approved).toBeFalsy();
    await topic.reload();
    expect(topic.approved).toBeFalsy();
  });

  it("update column touch option", async () => {
    const topic = await Topic.find(1);

    await assertChanges(
      () => topic.updated_at,
      null,
      {},
      async () => {
        await travel(1, {}, async () => {
          await topic.updateColumn("title", "super_title", { touch: true });
        });
      },
    );
  });

  it("update column touch option with specific time", async () => {
    const topic = await Topic.find(1);
    const newUpdatedAt = RubyDate.parse("2024-03-31 12:00:00");

    await assertChanges(
      () => topic.updated_at,
      null,
      { to: newUpdatedAt },
      async () => {
        await topic.updateColumn("title", "super_title", { touch: { time: newUpdatedAt } });
      },
    );
  });

  it("update column should not use setter method", async () => {
    const dev = (await CanonicalDeveloper.find(1)) as any;
    Object.defineProperty(dev, "salary", {
      configurable: true,
      get() {
        return this.readAttribute("salary");
      },
      set(value: number) {
        this.writeAttribute("salary", value * 2);
      },
    });

    await dev.updateColumn("salary", 80000);
    expect(dev.salary).toBe(80000);

    await dev.reload();
    expect(dev.salary).toBe(80000);
  });

  it("update column should raise exception if new record", async () => {
    const topic = new Topic();
    await expect(topic.updateColumn("approved", false)).rejects.toThrow(ActiveRecordError);
  });

  it("update column should not leave the object dirty", async () => {
    const topic = await Topic.find(1);
    await topic.updateColumn("content", "--- Have a nice day\n...\n");

    await topic.reload();
    await topic.updateColumn("content", "--- You too\n...\n");
    expect(topic.isChanged).toBe(false);

    await topic.reload();
    await topic.updateColumn("content", "--- Have a nice day\n...\n");
    expect(topic.isChanged).toBe(false);
  });

  it("update columns", async () => {
    const topic = await Topic.find(1);
    await topic.updateColumns({ approved: true, title: "Sebastian Topic" });
    expect(topic.approved).toBeTruthy();
    expect(topic.title).toBe("Sebastian Topic");
    await topic.reload();
    expect(topic.approved).toBeTruthy();
    expect(topic.title).toBe("Sebastian Topic");
  });

  it("update columns touch option updates timestamps", async () => {
    const topic = await Topic.find(1);

    await assertChanges(
      () => topic.updated_at,
      null,
      {},
      async () => {
        await travel(1, {}, async () => {
          await topic.updateColumns({ title: "super_title", touch: true });
        });
      },
    );
  });

  it("update columns touch option explicit column names", async () => {
    const topic = await Topic.find(1);

    await assertChanges(
      () => [topic.updated_at, topic.written_on],
      null,
      {},
      async () => {
        await travel(1, {}, async () => {
          await topic.updateColumns({ title: "super_title", touch: "written_on" });
        });
      },
    );
  });

  it("update columns touch option not overwrite explicit attribute", async () => {
    const topic = await Topic.find(1);
    const newUpdatedAt = RubyDate.parse("2024-03-31 12:00:00");

    await assertChanges(
      () => topic.updated_at,
      null,
      { to: newUpdatedAt },
      async () => {
        await topic.updateColumns({ title: "super_title", updated_at: newUpdatedAt, touch: true });
      },
    );
  });

  it("update columns touch option not overwrite explicit attribute with string key", async () => {
    const topic = await Topic.find(1);
    const newUpdatedAt = RubyDate.parse("2024-03-31 12:00:00");

    await assertChanges(
      () => topic.updated_at,
      null,
      { to: newUpdatedAt },
      async () => {
        await topic.updateColumns(
          new Map<string, unknown>([
            ["title", "super_title"],
            ["updated_at", newUpdatedAt],
            ["touch", true],
          ]),
        );
      },
    );
  });

  it("update columns touch option with specific time", async () => {
    const topic = await Topic.find(1);
    const newUpdatedAt = RubyDate.parse("2024-03-31 12:00:00");

    await assertChanges(
      () => topic.updated_at,
      null,
      { to: newUpdatedAt },
      async () => {
        await topic.updateColumns({ title: "super_title", touch: { time: newUpdatedAt } });
      },
    );
  });

  it("update columns should raise exception if new record", async () => {
    const topic = new Topic();
    await expect(topic.updateColumns({ approved: false })).rejects.toThrow(ActiveRecordError);
  });
});
describe("PersistenceTest", () => {
  const { cpkBooks } = fixtures(["cpkAuthors", "cpkBooks"]);

  it("destroy with single composite primary key", async () => {
    const book = cpkBooks("cpk_great_author_first_book");
    await assertDifference(
      () => CpkBook.count(),
      -1,
      null,
      async () => {
        const destroyed = (await CpkBook.destroy(book.id)) as CpkBook;
        expect(destroyed.id).toEqual(book.id);
      },
    );
  });

  it("destroy with multiple composite primary keys", async () => {
    const books = [
      cpkBooks("cpk_great_author_first_book"),
      cpkBooks("cpk_great_author_second_book"),
    ];
    await assertDifference(
      () => CpkBook.count(),
      -2,
      null,
      async () => {
        const destroyed = (await CpkBook.destroy(books.map((b) => b.id))) as CpkBook[];
        const byId = (a: CpkBook, b: CpkBook) =>
          JSON.stringify(a.id).localeCompare(JSON.stringify(b.id));
        expect([...destroyed].sort(byId)).toEqual(
          [...books].sort(byId).map((book) => ({
            asymmetricMatch: (other: CpkBook) => other.equals(book),
          })),
        );
        expect(destroyed.every((d) => d.isFrozen())).toBeTruthy();
      },
    );
  });

  it("destroy with invalid ids for a model that expects composite keys", async () => {
    const books = [
      cpkBooks("cpk_great_author_first_book"),
      cpkBooks("cpk_great_author_second_book"),
    ];
    const ids = books.map((b) => (b.id as unknown[])[0]);
    await expect(CpkBook.destroy(ids)).rejects.toThrow(RecordNotFound);
  });

  it("delete with single composite primary key", async () => {
    const book = cpkBooks("cpk_great_author_first_book");

    await assertDifference(
      () => CpkBook.count(),
      -1,
      null,
      async () => {
        expect(await CpkBook.delete(book.id)).toBe(1);
      },
    );
  });

  it("delete with multiple composite primary keys", async () => {
    const books = [
      cpkBooks("cpk_great_author_first_book"),
      cpkBooks("cpk_great_author_second_book"),
    ];

    await assertDifference(
      () => CpkBook.count(),
      -2,
      null,
      async () => {
        expect(await CpkBook.delete(books.map((b) => b.id))).toBe(2);
      },
    );
  });

  it("destroy for a failed to destroy cpk record", async () => {
    const book = cpkBooks("cpk_great_author_first_book");
    book.failDestroy = true;
    await expect(book.destroyBang()).rejects.toThrow(RecordNotDestroyed);
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  const { topics } = fixtures(["topics", "companies"]);

  it("becomes after reload schema from cache", () => {
    (Reply as any).defineAttributeMethods();
    Reply.serialize("content");
    const t = topics("first");
    expect(t.becomes(Reply)).toBeInstanceOf(Reply);
    expect(t.becomes(Reply).title).toBe("The First Topic");
  });

  it("becomes wont break mutation tracking", () => {
    const topic = topics("first");
    const reply = topic.becomes(Reply);

    expect(Number((topic as any).idInDatabase)).toBe(1);
    assertEmpty((topic as any).attributesInDatabase);

    expect(Number((reply as any).idInDatabase)).toBe(1);
    assertEmpty((reply as any).attributesInDatabase);
  });

  it("becomes initializes missing attributes", () => {
    const company = new Company({ name: "GrowingCompany" });
    const client = company.becomes(LargeClient);
    expect((client as any).extraSize).toBe(50);
  });

  it("becomes keeps extra attributes", () => {
    const client = new LargeClient({ name: "ShrinkingCompany" });
    const company = client.becomes(Company);
    expect((company as any).readAttribute("extraSize")).toBe(50);
    expect((client as any).extraSize).toBe(50);
  });

  it("preserve original sti type", () => {
    const reply = topics("second");
    expect((reply as any).type).toBe("Reply");

    const topic = reply.becomes(Topic);
    expect((reply as any).type).toBe("Reply");

    expect(topic).toBeInstanceOf(Topic);
    expect((topic as any).type).toBe("Reply");
  });

  it("update sti subclass type", async () => {
    expect(topics("first")).toBeInstanceOf(Topic);

    const reply = topics("first").becomesBang(Reply);
    expect(reply).toBeInstanceOf(Reply);
    await (reply as any).saveBang();
    expect(await Reply.find((reply as any).id)).toBeInstanceOf(Reply);
  });
});

describe("PersistenceTest", () => {
  const { developers } = fixtures(["developers", "minivans", "speedometers"]);

  it("update attribute for readonly attribute", async () => {
    const minivan = await Minivan.find("m1");
    await expect(minivan.updateAttribute("color", "black")).rejects.toThrow(ActiveRecordError);
  });

  it("update attribute for readonly attribute!", async () => {
    const minivan = await Minivan.find("m1");
    await expect((minivan as any).updateAttributeBang("color", "black")).rejects.toThrow(
      ActiveRecordError,
    );
  });

  it("update column for readonly attribute", async () => {
    const minivan = await Minivan.find("m1");
    const prevColor = minivan.color;
    await expect(minivan.updateColumn("color", "black")).rejects.toThrow(ActiveRecordError);
    expect(minivan.color).toBe(prevColor);
  });

  it("update columns with one readonly attribute", async () => {
    const minivan = await Minivan.find("m1");
    const prevColor = minivan.color;
    const prevName = minivan.name;
    await expect(minivan.updateColumns({ name: "My old minivan", color: "black" })).rejects.toThrow(
      ActiveRecordError,
    );
    expect(minivan.color).toBe(prevColor);
    expect(minivan.name).toBe(prevName);

    await minivan.reload();
    expect(minivan.color).toBe(prevColor);
    expect(minivan.name).toBe(prevName);
  });

  it("update columns should not use setter method", async () => {
    const dev = (await CanonicalDeveloper.find(1)) as any;
    Object.defineProperty(dev, "salary", {
      configurable: true,
      get() {
        return this.readAttribute("salary");
      },
      set(value: number) {
        this.writeAttribute("salary", value * 2);
      },
    });

    await dev.updateColumns({ salary: 80000 });
    expect(dev.salary).toBe(80000);

    await dev.reload();
    expect(dev.salary).toBe(80000);
  });

  it("update column with default scope", async () => {
    const developer = (await DeveloperCalledDavid.first())! as any;
    developer.name = "John";
    await developer.saveBang();

    expect(await developer.updateColumn("name", "Will")).toBeTruthy();
  });

  it("update columns with default scope", async () => {
    const developer = (await DeveloperCalledDavid.first())! as any;
    developer.name = "John";
    await developer.saveBang();

    expect(await developer.updateColumns({ name: "Will" })).toBeTruthy();
  });

  it("persisted returns boolean", async () => {
    let developer = new CanonicalDeveloper({ name: "Jose" });
    expect(developer.isPersisted()).toBe(false);
    await developer.saveBang();
    expect(developer.isPersisted()).toBe(true);

    developer = (await CanonicalDeveloper.first())!;
    expect(developer.isPersisted()).toBe(true);
    await developer.destroy();
    expect(developer.isPersisted()).toBe(false);

    developer = (await CanonicalDeveloper.last())!;
    expect(developer.isPersisted()).toBe(true);
    await developer.delete();
    expect(developer.isPersisted()).toBe(false);
  });

  it("update columns with model having primary key other than id", async () => {
    const minivan = await Minivan.find("m1");
    const newName = "sebavan";
    await minivan.updateColumns({ name: newName });
    expect(minivan.name).toBe(newName);
  });

  it("update columns should not modify updated at", async () => {
    void developers;
    const developer = await CanonicalDeveloper.find(1);
    const prevMonth = RubyTime.utc(2003, 6, 16);

    await (developer as any).updateColumns({ updated_at: prevMonth });
    expect(epochMs((developer as any).updated_at)).toBe(epochMs(prevMonth));

    await (developer as any).updateColumns({ salary: 80000 });
    expect(epochMs((developer as any).updated_at)).toBe(epochMs(prevMonth));
    expect((developer as any).salary).toBe(80000);

    await (developer as any).reload();
    expect(epochMs((developer as any).updated_at)).toBe(epochMs(prevMonth));
    expect((developer as any).salary).toBe(80000);
  });
});

describe("PersistenceTest", () => {
  constSet(TopLevel, "ChatMessage", ChatMessage);
  constSet(TopLevel, "ChatMessageCustomPk", ChatMessageCustomPk);
  fixtures([]);

  it.skipIf(adapterType !== "postgres")("create model with uuid pk populates id", async () => {
    const message = await ChatMessage.create({ content: "New Message" });
    expect((message as any).id).not.toBeNull();

    const messageReloaded = await ChatMessage.find((message as any).id);
    expect((messageReloaded as any).content).toBe("New Message");
  });

  it.skipIf(adapterType !== "postgres")(
    "create model with custom named uuid pk populates id",
    async () => {
      const message = await ChatMessageCustomPk.create({ content: "New Message" });
      expect((message as any).message_id).not.toBeNull();

      const messageReloaded = await ChatMessageCustomPk.find((message as any).message_id);
      expect((messageReloaded as any).content).toBe("New Message");
    },
  );
});

describe("PersistenceTest", () => {
  const { topics } = fixtures(["companies", "topics"]);
  beforeAll(async () => {
    await (Company as unknown as { loadSchema(): Promise<void> }).loadSchema();
  });

  it("becomes includes changed attributes", () => {
    const company = new Company({ name: "37signals" }) as any;
    const client = company.becomes(Client);
    expect(client.name).toBe("37signals");
    expect(client.changedAttributeNamesToSave).toEqual(["name"]);
  });

  it("becomes preserve record status", async () => {
    const company = new Company({ name: "37signals" });
    let client = company.becomes(Client);
    expect(client.isNewRecord()).toBeTruthy();

    await company.save();
    client = company.becomes(Client);
    expect(client.isPersisted()).toBeTruthy();
    expect(client.isPreviouslyNewRecord()).toBeTruthy();
  });

  it("becomes preserve mark for destruction", () => {
    const topic = topics("first");
    topic.markForDestruction();
    expect(topic.markedForDestruction()).toBeTruthy();

    const reply = topic.becomes(Reply);
    expect(reply.markedForDestruction()).toBeTruthy();
  });
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  fixtures(["topics", "developers", "parrots"]);

  it("save valid record", async () => {
    const topic = new Topic({ title: "New Topic" });
    expect(await topic.saveBang()).toBeTruthy();
  });

  it("save invalid record", async () => {
    const reply = new WrongReply({ title: "New reply" });
    const promise = reply.saveBang();
    await expect(promise).rejects.toThrow(RecordInvalid);
    const error = await promise.catch((e: Error) => e);

    expect((error as Error).message).toBe("Validation failed: Content Empty");
  });

  it("reload via querycache", async () => {
    const connection = await Base.leaseConnection();
    connection.enableQueryCacheBang();
    connection.clearQueryCache();
    expect(connection.queryCacheEnabled).toBeTruthy();
    const parrot = await Parrot.create({ name: "Shane" });

    const foundParrot = await Parrot.find(parrot.id);
    expect(foundParrot.id).toBe(parrot.id);

    expect(connection.queryCache!.size).toBe(1);
    await Base.uncached(async () => {
      (foundParrot as any).name = "Mary";
      await foundParrot.save();
    });

    await foundParrot.reload();
    expect((foundParrot as any).name).toBe("Mary");

    const foundParrot2 = await Parrot.find(parrot.id);
    expect((foundParrot2 as any).name).toBe("Mary");

    connection.disableQueryCacheBang();
  });
});

describe("QueryConstraintsTest", () => {
  const { self, clothingItems } = fixtures(["clothingItems", "dashboards", "topics", "posts"]);

  async function assertUsesQueryConstraintsOnReload(object: any, columns: string[]) {
    if (columns.length === 0) throw new Error("columns argument must not be empty");

    const sql = (await self().captureSql({}, async () => object.reload()))[0];
    for (const column of columns) {
      expect(sql).toMatch(new RegExp(`WHERE .*${column}`));
    }
  }

  beforeAll(async () => {
    await ClothingItem.loadSchema();
  });

  it("query constraints list is nil if primary key is nil", async () => {
    class DevelopersProjects extends Base {
      static tableName = "developers_projects";
    }
    await DevelopersProjects.loadSchema();
    expect(DevelopersProjects.primaryKey).toBeNull();
    expect(queryConstraintsList.call(DevelopersProjects as any)).toBeNull();
  });

  it("query constraints list is nil for non cpk model", () => {
    expect(queryConstraintsList.call(CanonicalPost as any)).toBeNull();
    expect(queryConstraintsList.call(Dashboard as any)).toBeNull();
  });

  it("query constraints list equals to composite primary key", () => {
    expect(queryConstraintsList.call(CpkOrder as any)).toEqual(["shop_id", "id"]);
    expect(queryConstraintsList.call(CpkBook as any)).toEqual(["author_id", "id"]);
  });

  it("child keeps parents query constraints", async () => {
    const clothingItem = clothingItems("green_t_shirt");
    await assertUsesQueryConstraintsOnReload(clothingItem, ["clothing_type", "color"]);

    const usedClothingItem = clothingItems("used_blue_jeans");
    await assertUsesQueryConstraintsOnReload(usedClothingItem, ["clothing_type", "color"]);
  });

  it("child keeps parents query constraints derived from composite pk", () => {
    expect(queryConstraintsList.call(CpkBestSeller as any)).toEqual(["author_id", "id"]);
  });

  it("query constraints raises an error when no columns provided", () => {
    class NoColumns extends Base {
      static tableName = "topics";
    }
    expect(() => queryConstraints.call(NoColumns as any)).toThrow(ArgumentError);
  });

  it("child class with query constraints overrides parents", () => {
    expect(queryConstraintsList.call(ClothingItemSized as any)).toEqual([
      "clothing_type",
      "color",
      "size",
    ]);
  });
});

describe("PersistenceTest", () => {
  constSet(TopLevel, "Default", Default);
  fixtures([], { useTransactionalTests: false });

  async function buildDefaultsTable() {
    const connection = await Base.leaseConnection();
    if (adapterType === "postgres") {
      const pg = connection as PostgreSQLAdapter;
      const supportsVirtualColumns = await pg.supportsVirtualColumns();
      await pg.createTable("defaults", { force: true }, (d) => {
        if (supportsVirtualColumns) {
          d.virtual("virtual_stored_number", {
            type: "integer",
            as: "random_number * 10",
            stored: true,
          });
        }
        d.integer("random_number", { default: () => "random() * 100" });
        d.string("ruby_on_rails", { default: () => "concat('Ruby ', 'on ', 'Rails')" });
        d.date("modified_date", { default: () => "CURRENT_DATE" });
        d.date("modified_date_function", { default: () => "now()" });
        d.date("fixed_date", { default: "2004-01-01" });
        d.datetime("modified_time", { default: () => "CURRENT_TIMESTAMP" });
        d.datetime("modified_time_without_precision", {
          precision: null,
          default: () => "CURRENT_TIMESTAMP",
        });
        d.datetime("modified_time_with_precision_0", {
          precision: 0,
          default: () => "CURRENT_TIMESTAMP",
        });
        d.datetime("modified_time_function", { default: () => "now()" });
        d.datetime("fixed_time", { default: "2004-01-01 00:00:00.000000-00" });
        d.timestamptz("fixed_time_with_time_zone", { default: "2004-01-01 01:00:00+1" });
        d.column("char1", "char(1)", { default: "Y" });
        d.string("char2", { limit: 50, default: "a varchar field" });
        d.text("char3", { default: "a text field" });
        d.bigint("bigint_default", { default: () => "0::bigint" });
        d.binary("binary_default_function", { default: () => "convert_to('A', 'UTF8')" });
      });
    } else if (adapterType === "sqlite") {
      await connection.createTable("defaults", { force: true }, (t) => {
        t.integer("random_number", { default: () => "ABS(RANDOM())" });
        t.string("ruby_on_rails", { default: () => "('Ruby ' || 'on ' || 'Rails')" });
        t.date("modified_date", { default: () => "CURRENT_DATE" });
        t.date("modified_date_function", { default: () => "DATE('now')" });
        t.date("fixed_date", { default: "2004-01-01" });
        t.datetime("modified_time", { default: () => "CURRENT_TIMESTAMP" });
        t.datetime("modified_time_without_precision", {
          precision: null,
          default: () => "CURRENT_TIMESTAMP",
        });
        t.datetime("modified_time_with_precision_0", {
          precision: 0,
          default: () => "CURRENT_TIMESTAMP",
        });
        t.datetime("modified_time_function", { default: () => "DATETIME('now')" });
        t.datetime("fixed_time", { default: "2004-01-01 00:00:00.000000-00" });
        t.column("char1", "char(1)", { default: "Y" });
        t.string("char2", { limit: 50, default: "a varchar field" });
        t.text("char3", { default: "a text field" });
      });
    } else {
      const supportsDefaultExpression =
        (
          connection as { supportsDefaultExpression?: () => boolean }
        ).supportsDefaultExpression?.() ?? false;
      await connection.createTable("defaults", { force: true }, (t) => {
        t.date("fixed_date", { default: "2004-01-01" });
        t.datetime("fixed_time", { default: "2004-01-01 00:00:00" });
        t.column("char1", "char(1)", { default: "Y" });
        t.string("char2", { limit: 50, default: "a varchar field" });
        if (supportsDefaultExpression) {
          t.binary("uuid", { limit: 36, default: () => "(uuid())" });
          t.string("char2_concatenated", { default: () => "(concat(`char2`, '-'))" });
        }
      });
    }
    await (Default as unknown as { loadSchema(): Promise<void> }).loadSchema();
  }

  async function withDefaultsTable(assertions: (record: any) => void | Promise<void>) {
    await buildDefaultsTable();
    try {
      const record = (await Default.create()) as any;
      expect(record.id).not.toBeNull();
      await assertions(record);
    } finally {
      await (await Base.leaseConnection()).dropTable("defaults", { ifExists: true });
    }
  }

  it.skipIf(adapterType !== "postgres")("fills auto populated columns on creation", async () => {
    await withDefaultsTable(async (record) => {
      expect(record.ruby_on_rails).toBe("Ruby on Rails");
      if (await ((await Base.leaseConnection()) as PostgreSQLAdapter).supportsVirtualColumns()) {
        expect(record.virtual_stored_number).not.toBeNull();
      }
      expect(record.random_number).not.toBeNull();
      expect(record.modified_date).not.toBeNull();
      expect(record.modified_date_function).not.toBeNull();
      expect(record.modified_time).not.toBeNull();
      expect(record.modified_time_without_precision).not.toBeNull();
      expect(record.modified_time_function).not.toBeNull();
      expect(Buffer.from(record.binary_default_function).toString()).toBe("A");

      if (await ((await Base.leaseConnection()) as PostgreSQLAdapter).supportsIdentityColumns()) {
        class IdentityTable extends Base {
          static tableName = "postgresql_identity_table";
        }
        constSet(TopLevel, "IdentityTable", IdentityTable);
        DescendantsTracker.registerSubclass(Base, IdentityTable);
        await (IdentityTable as unknown as { loadSchema(): Promise<void> }).loadSchema();
        const identityRecord = (await IdentityTable.createBang()) as any;
        expect(identityRecord.id).not.toBeNull();
      }
    });
  });

  it.skipIf(adapterType !== "sqlite")("fills auto populated columns on creation", async () => {
    await withDefaultsTable((record) => {
      expect(record.ruby_on_rails).toBe("Ruby on Rails");
      expect(record.random_number).not.toBeNull();
      expect(record.modified_date).not.toBeNull();
      expect(record.modified_date_function).not.toBeNull();
      expect(record.modified_time).not.toBeNull();
      expect(record.modified_time_without_precision).not.toBeNull();
      expect(record.modified_time_function).not.toBeNull();
    });
  });

  it.skipIf(adapterType !== "mysql")("fills auto populated columns on creation", async () => {
    await withDefaultsTable(async (record) => {
      expect(record.char1).not.toBeNull();
      const supportsDefaultExpression =
        (
          (await Base.leaseConnection()) as { supportsDefaultExpression?: () => boolean }
        ).supportsDefaultExpression?.() ?? false;
      if (
        supportsDefaultExpression &&
        (await (await Base.leaseConnection()).supportsInsertReturning?.())
      ) {
        expect(record.uuid).not.toBeNull();
      }
    });
  });
});

describe("PersistenceTest", () => {
  constSet(TopLevel, "PkAutopopulatedByATriggerRecord", PkAutopopulatedByATriggerRecord);
  fixtures([]);

  const supportsTrigger = adapterSupports("insert_returning") && adapterType !== "sqlite";

  beforeAll(async () => {
    if (!supportsTrigger) return;
    await (
      PkAutopopulatedByATriggerRecord as unknown as { loadSchema(): Promise<void> }
    ).loadSchema();
  });

  it.skipIf(adapterType === "sqlite" || !adapterSupports("insert_returning"))(
    "model with no auto populated fields still returns primary key after insert",
    async () => {
      const record = (await PkAutopopulatedByATriggerRecord.create()) as any;

      expect(record.id).not.toBeNull();
      expect(record.id > 0).toBeTruthy();
    },
  );
});

describe("PersistenceTest", () => {
  const Topic = CanonicalTopic;
  fixtures(["topics"]);

  it("update attribute in before validation respects callback chain", async () => {
    let counter = 0;
    const callOnce = (record: any) => {
      if (record.isSavedChangeToAuthor_name()) counter += 1;
    };
    class TrackingTopic extends Topic {
      static {
        const self = this as any;
        self.beforeValidation(async function (this: any) {
          await this.updateAttribute("author_name", "David");
        });
        self.afterCreate(function (this: any) {
          callOnce(this);
        });
        self.afterUpdate(function (this: any) {
          if (this.isSavedChangeToAuthor_name()) callOnce(this);
        });
      }
    }
    constSet(TopLevel, "TrackingTopic", TrackingTopic);
    DescendantsTracker.registerSubclass(Topic, TrackingTopic);

    await TrackingTopic.create({ title: "New Topic", author_name: "Not David" });

    expect(counter).toBe(1);
  });

  it("persist inherited class with different table name", async () => {
    class MinimalisticAircraft extends Minimalistic {
      static {
        this.tableName = "aircraft";
      }
    }
    constSet(TopLevel, "MinimalisticAircraft", MinimalisticAircraft);
    DescendantsTracker.registerSubclass(Minimalistic, MinimalisticAircraft);

    await assertDifference(
      () => Aircraft.count(),
      1,
      null,
      async () => {
        const aircraft = (await MinimalisticAircraft.create({ name: "Wright Flyer" })) as any;
        aircraft.name = "Wright Glider";
        await aircraft.save();
      },
    );

    expect(((await Aircraft.last()) as any).name).toBe("Wright Glider");
  });
});
