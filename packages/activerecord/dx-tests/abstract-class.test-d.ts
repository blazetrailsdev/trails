import { describe, it, expectTypeOf } from "vitest";
import { Base, type Relation } from "@blazetrails/activerecord";

abstract class ApplicationRecord extends Base {
  static {
    this.abstractClass = true;
  }
}

abstract class ContentRecord extends ApplicationRecord {
  static {
    this.abstractClass = true;
    this.belongsTo("author");
    this.enum("status", ["draft", "published"]);
    this.beforeSave((record) => {
      expectTypeOf(record).toEqualTypeOf<ContentRecord>();
    });
    this.afterCommit(":notify", { on: "create" });
    this.encrypts("secret");
    this.store("settings", { accessors: ["color"] });
    this.composedOf("balance", { mapping: ["amount", "amount"] });
  }
}

class Story extends ApplicationRecord {
  declare title: string;

  static {
    this.tableName = "stories";
    this.attribute("title", "string");
  }
}

describe("abstract class DX — a TypeScript abstract class as an AR abstract class", () => {
  it("a concrete subclass of an abstract class queries through inherited statics", async () => {
    expectTypeOf(await Story.where({ title: "x" })).toEqualTypeOf<Story[]>();
    expectTypeOf(await Story.create({ title: "x" })).toEqualTypeOf<Story>();
    expectTypeOf(await Story.first()).toEqualTypeOf<Story | null>();
    expectTypeOf(Story.columnNames()).toEqualTypeOf<string[]>();
    expectTypeOf(await Story.pluck("title")).toEqualTypeOf<string[]>();
    await Story.loadSchema();
    await ApplicationRecord.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    ApplicationRecord.where({});
    ApplicationRecord.from("stories");
    expectTypeOf(ApplicationRecord.columnNames()).toEqualTypeOf<string[]>();
  });

  it("the abstract class itself reaches every static that does not construct", async () => {
    expectTypeOf(await ApplicationRecord.find(1)).toEqualTypeOf<ApplicationRecord>();
    expectTypeOf(await ApplicationRecord.first()).toEqualTypeOf<ApplicationRecord | null>();
    expectTypeOf(await ApplicationRecord.count()).toEqualTypeOf<number>();
    expectTypeOf(
      await ApplicationRecord.findBy({ title: "x" }),
    ).toEqualTypeOf<ApplicationRecord | null>();
    expectTypeOf(ApplicationRecord.order("title")).toEqualTypeOf<Relation<ApplicationRecord>>();
    expectTypeOf(ApplicationRecord.limit(1)).toEqualTypeOf<Relation<ApplicationRecord>>();
  });

  it("the abstract class itself declares and reads its reflections", () => {
    expectTypeOf(ContentRecord.reflectOnAssociation("author")).toEqualTypeOf(
      Story.reflectOnAssociation("author"),
    );
    expectTypeOf(ContentRecord.polymorphicName()).toEqualTypeOf<string>();
    ContentRecord.whilePreventingWrites(() => undefined);
  });

  it("create / new on the abstract class itself is a type error", async () => {
    // @ts-expect-error an abstract class cannot be instantiated
    void new ApplicationRecord();
    // @ts-expect-error an abstract class cannot be created
    await ApplicationRecord.create({});
    // @ts-expect-error an abstract class cannot be created
    await ApplicationRecord.createBang({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.findOrCreateBy({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.findOrCreateByBang({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.findOrInitializeBy({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.createOrFindBy({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.createOrFindByBang({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.firstOrCreate({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.firstOrCreateBang({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.firstOrInitialize({});
    // @ts-expect-error a miss builds a record
    await ApplicationRecord.authenticateBy({ title: "x", password: "y" });
  });
});
