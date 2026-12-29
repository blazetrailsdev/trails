import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { StrictValidationFailed } from "@blazetrails/activemodel";
import { fixtures } from "../../support/use-fixtures.js";
import { Subscriber } from "../../models/subscriber.js";
import { Topic } from "../../models/topic.js";
import { Base } from "../../../lib/base.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { PoolConfig } from "../../../lib/connection-adapters/pool-config.js";
import { ConnectionPool } from "../../../lib/connection-adapters/abstract/connection-pool.js";
import type { TestDatabaseAdapter } from "../../support/test-adapter.js";
import { assertQueriesCount, assertNoQueries } from "../../../lib/testing/query-assertions.js";
import { establishConnectionTo } from "../../support/adapter-double.js";

describe("UniquenessValidationContextTest", () => {
  fixtures(["topics"]);

  beforeAll(() => {
    constSet(TopLevel, "Topic", Topic);
  });

  afterEach(() => {
    Topic.clearValidatorsBang();
  });

  it("uniqueness honors on: :create context", async () => {
    Topic.validatesUniquenessOf("title", { on: "create" });

    await Topic.createBang({ title: "ctx-unique" });

    const dup = new Topic({ title: "ctx-unique" });
    expect(await dup.isValid()).toBe(false);
    expect(dup.errors.messagesFor("title")).toEqual(["has already been taken"]);

    const other = await Topic.createBang({ title: "ctx-other" });
    other.writeAttribute("title", "ctx-unique");
    expect(await other.isValid("update")).toBe(true);
  });

  it("uniqueness honors on: :update context", async () => {
    Topic.validatesUniquenessOf("title", { on: "update" });

    await Topic.createBang({ title: "upd-unique" });

    const created = new Topic({ title: "upd-unique" });
    expect(await created.isValid("create")).toBe(true);

    const persisted = await Topic.createBang({ title: "upd-other" });
    persisted.writeAttribute("title", "upd-unique");
    expect(await persisted.isValid("update")).toBe(false);
    expect(persisted.errors.messagesFor("title")).toEqual(["has already been taken"]);
  });

  it("strict: true raises StrictValidationFailed on a uniqueness collision", async () => {
    Topic.validatesUniquenessOf("title", { strict: true });

    await Topic.createBang({ title: "strict-dup" });

    const dup = new Topic({ title: "strict-dup" });
    await expect(dup.isValid()).rejects.toThrow(StrictValidationFailed);

    const unique = new Topic({ title: "strict-unique" });
    expect(await unique.isValid()).toBe(true);
  });
});

describe("UniquenessCoveredByUniqueIndexAdapterResolutionTest", () => {
  let adapter: TestDatabaseAdapter;
  let pool: ConnectionPool;
  let restoreDirectSubscriber: () => Promise<void>;

  class DirectSubscriber extends Subscriber {
    static tableName = "direct_subscribers";
  }

  beforeAll(async () => {
    const config = Base.connectionPool().dbConfig;
    const dbConfig = new HashConfig(config.envName, config.name, {
      ...config.configurationHash,
      maxConnections: 1,
    });
    pool = new ConnectionPool(new PoolConfig(Base, dbConfig, "writing", "default"));
    adapter = await pool.leaseConnection();
    await adapter.dropTable("direct_subscribers", { ifExists: true });
    await adapter.createTable("direct_subscribers", { id: false }, (t) => {
      t.string("nick", { null: false });
      t.string("name");
      t.integer("id");
      t.integer("books_count", { null: false, default: 0 });
      t.integer("update_count", { null: false, default: 0 });
      t.index("nick", { unique: true });
    });
    pool.releaseConnection();
    restoreDirectSubscriber = await establishConnectionTo(DirectSubscriber, adapter);
    await DirectSubscriber.loadSchema();
  });

  afterAll(async () => {
    await restoreDirectSubscriber();
    await adapter.dropTable("direct_subscribers", { ifExists: true });
    await pool.disconnectBang();
  });

  it("skips the existence check for a directly assigned adapter", async () => {
    DirectSubscriber.clearValidatorsBang();
    DirectSubscriber.validatesUniquenessOf("nick");

    const s = await DirectSubscriber.createBang({ nick: "direct-abc" });
    s.writeAttribute("name", "John");

    await assertNoQueries(async () => {
      await s.isValid();
    });

    s.writeAttribute("nick", "direct-abc v2");
    await assertQueriesCount(1, async () => {
      await s.isValid();
    });
  });
});

describe("UniquenessValidationTest", () => {
  fixtures(["topics"]);

  beforeAll(() => {
    constSet(TopLevel, "Topic", Topic);
  });

  afterEach(() => {
    Topic.clearValidatorsBang();
  });

  it("validate uniqueness of with multiple attributes and array forms", async () => {
    Topic.validatesUniquenessOf(["title"], "author_name");

    const uniqValidators = Topic.validators().filter(
      (v) => (v as { kind?: string }).kind === "uniqueness",
    );
    expect(uniqValidators).toHaveLength(1);
    expect((uniqValidators[0] as { attributes: readonly string[] }).attributes).toEqual([
      "title",
      "author_name",
    ]);

    const collideTitle = new Topic({ title: "The First Topic", author_name: "Someone Else" });
    expect(await collideTitle.save()).toBeFalsy();
    expect(collideTitle.errors.messagesFor("title")).toEqual(["has already been taken"]);
    expect(collideTitle.errors.messagesFor("author_name")).toEqual([]);

    const collideAuthor = new Topic({ title: "A Brand New Title", author_name: "David" });
    expect(await collideAuthor.save()).toBeFalsy();
    expect(collideAuthor.errors.messagesFor("author_name")).toEqual(["has already been taken"]);
    expect(collideAuthor.errors.messagesFor("title")).toEqual([]);

    const unique = new Topic({ title: "A Brand New Title", author_name: "Nobody In Fixtures" });
    expect(await unique.save()).toBeTruthy();
  });
});
