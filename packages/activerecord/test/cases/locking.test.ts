import { describe, it, expect, beforeAll } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import {
  Base,
  StaleObjectError,
  ReadonlyAttributeError,
  RecordNotUnique,
  RecordNotFound,
  RecordInvalid,
  ReadOnlyError,
} from "../../lib/index.js";

import { squish } from "@blazetrails/activesupport";
import { currentAdapter } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";
import { LockVersionValidatedPerson, Person, RichPerson } from "../models/person.js";
import { Frog } from "../models/frog.js";
import { Treasure } from "../models/treasure.js";
import { StringKeyObject } from "../models/string-key-object.js";
import { LegacyThing } from "../models/legacy-thing.js";
import { Reference } from "../models/reference.js";
import { Job } from "../models/job.js";
import { Comment } from "../models/comment.js";
import { PersonalLegacyThing } from "../models/personal-legacy-thing.js";
import { Ship } from "../models/ship.js";
import { LockWithoutDefault } from "../models/lock-without-default.js";
import { LockWithCustomColumnWithoutDefault } from "../models/lock-with-custom-column-without-default.js";
import { Car } from "../models/car.js";
import { Wheel } from "../models/wheel.js";
import { Bulb, CustomBulb, FunkyBulb, FailedBulb } from "../models/bulb.js";
import { Engine } from "../models/engine.js";
import { Reader } from "../models/reader.js";
import {
  assertDifference,
  assertEmpty,
  assertNotEmpty,
  assertNothingRaised,
  assertRaise,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { assertNotDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { Time as RubyTime } from "@blazetrails/date";
import { assertQueriesCount } from "../../lib/testing/query-assertions.js";
import { adapterType } from "../support/test-adapter.js";
import { deprecator } from "../../lib/deprecator.js";

describe("OptimisticLockingTest", () => {
  const { people, stringKeyObjects, legacyThings, references } = fixtures([
    "people",
    "stringKeyObjects",
    "legacyThings",
    "references",
    "treasures",
    "peoplesTreasures",
  ]);
  beforeAll(async () => {
    constSet(TopLevel, "Car", Car);
    constSet(TopLevel, "Wheel", Wheel);
    constSet(TopLevel, "Bulb", Bulb);
    constSet(TopLevel, "CustomBulb", CustomBulb);
    constSet(TopLevel, "FunkyBulb", FunkyBulb);
    constSet(TopLevel, "FailedBulb", FailedBulb);
    constSet(TopLevel, "Engine", Engine);
    await Car.resetColumnInformation();
    await Wheel.resetColumnInformation();
    await Car.loadSchema();
    await Wheel.loadSchema();
    constSet(TopLevel, "Treasure", Treasure);
    constSet(TopLevel, "Reference", Reference);
    constSet(TopLevel, "Job", Job);
    constSet(TopLevel, "Comment", Comment);
    constSet(TopLevel, "PersonalLegacyThing", PersonalLegacyThing);
  });

  it("quote value passed lock col", async () => {
    const p1 = await Person.find(people("michael").id);
    expect(p1.lock_version).toBe(0);
    p1.first_name = "anika2";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
  });

  it("non integer lock existing", async () => {
    const s1 = await StringKeyObject.find(stringKeyObjects("first").id);
    const s2 = await StringKeyObject.find(stringKeyObjects("first").id);
    expect(s1.lock_version).toBe(0);
    expect(s2.lock_version).toBe(0);
    s1.name = "updated record";
    await s1.saveBang();
    expect(s1.lock_version).toBe(1);
    expect(s2.lock_version).toBe(0);
    s2.name = "doubly updated record";
    await expect(s2.saveBang()).rejects.toThrow(StaleObjectError);
  });

  it("non integer lock destroy", async () => {
    const s1 = await StringKeyObject.find(stringKeyObjects("first").id);
    const s2 = await StringKeyObject.find(stringKeyObjects("first").id);
    expect(s1.lock_version).toBe(0);
    expect(s2.lock_version).toBe(0);
    s1.name = "updated record";
    await s1.saveBang();
    expect(s1.lock_version).toBe(1);
    expect(s2.lock_version).toBe(0);
    await expect(s2.destroy()).rejects.toThrow(StaleObjectError);
    expect(await s1.destroy()).toBeTruthy();
    expect(s1.isFrozen()).toBeTruthy();
    expect(s1.isDestroyed()).toBeTruthy();
    await expect(StringKeyObject.find(stringKeyObjects("first").id)).rejects.toThrow(
      RecordNotFound,
    );
  });

  it("lock existing", async () => {
    const p1 = await Person.find(people("michael").id);
    const p2 = await Person.find(people("michael").id);
    expect(p1.lock_version).toBe(0);
    expect(p2.lock_version).toBe(0);
    p1.first_name = "stu";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
    expect(p2.lock_version).toBe(0);
    p2.first_name = "sue";
    await expect(p2.saveBang()).rejects.toThrow(StaleObjectError);
  });

  it("lock destroy", async () => {
    class LockPerson extends Base {
      declare first_name: string;
      declare lock_version: number;
      static {
        this.attribute("id", "integer");
        this._tableName = "people";
        this.attribute("first_name", "string");
        this.attribute("lock_version", "integer", { default: 0 });
      }
    }
    const p1 = await LockPerson.find(people("michael").id);
    const p2 = await LockPerson.find(people("michael").id);
    expect(p1.lock_version).toBe(0);
    expect(p2.lock_version).toBe(0);
    p1.first_name = "stu";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
    expect(p2.lock_version).toBe(0);
    await expect(p2.destroy()).rejects.toThrow(StaleObjectError);
    expect(await p1.destroy()).toBeTruthy();
    expect(p1.isFrozen()).toBeTruthy();
    expect(p1.isDestroyed()).toBeTruthy();
    await expect(LockPerson.find(people("michael").id)).rejects.toThrow(RecordNotFound);
  });

  it("lock repeating", async () => {
    const p1 = await Person.find(people("michael").id);
    const p2 = await Person.find(people("michael").id);
    expect(p1.lock_version).toBe(0);
    expect(p2.lock_version).toBe(0);
    p1.first_name = "stu";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
    expect(p2.lock_version).toBe(0);
    p2.first_name = "sue";
    await expect(p2.saveBang()).rejects.toThrow(StaleObjectError);
    p2.first_name = "sue2";
    await expect(p2.saveBang()).rejects.toThrow(StaleObjectError);
  });

  it("lock new", async () => {
    const p1 = new Person({ first_name: "anika" });
    expect(p1.lock_version).toBe(0);
    p1.first_name = "anika2";
    await p1.saveBang();
    const p2 = await Person.find(p1.id);
    expect(p1.lock_version).toBe(0);
    expect(p2.lock_version).toBe(0);
    p1.first_name = "anika3";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
    expect(p2.lock_version).toBe(0);
    p2.first_name = "sue";
    await expect(p2.saveBang()).rejects.toThrow(StaleObjectError);
  });

  it("lock exception record", async () => {
    const p1 = new Person({ first_name: "mira" });
    expect(p1.lock_version).toBe(0);
    p1.first_name = "mira2";
    await p1.saveBang();
    const p2 = await Person.find(p1.id);
    expect(p1.lock_version).toBe(0);
    expect(p2.lock_version).toBe(0);
    p1.first_name = "mira3";
    await p1.saveBang();
    p2.first_name = "sue";
    const error = await assertRaise([StaleObjectError], {}, () => p2.saveBang());
    expect(error.record).toBe(p2);
  });

  it("lock new when explicitly passing nil", async () => {
    const p1 = new Person({ first_name: "anika", lock_version: null });
    await p1.saveBang();
    expect(p1.lock_version).toBe(0);
  });

  it("lock new when explicitly passing value", async () => {
    const p1 = new Person({ first_name: "Douglas Adams", lock_version: 42 });
    await p1.saveBang();
    expect(p1.lock_version).toBe(42);
  });

  it("touch existing lock", async () => {
    const p1 = await Person.find(people("michael").id);
    expect(p1.lock_version).toBe(0);
    await p1.touch();
    expect(p1.lock_version).toBe(1);
    expect(p1.isChanged).toBeFalsy();
    expect(p1.isSavedChanges()).toBeTruthy();
    expect([...p1.savedChanges.keys()].sort()).toEqual(["lock_version", "updated_at"]);
  });

  it("touch stale object", async () => {
    const person = await Person.createBang({ first_name: "Mehmet Emin" });
    const stalePerson = await Person.find(person.id);
    await person.updateAttribute("gender", "M");
    await expect(stalePerson.touch()).rejects.toThrow(StaleObjectError);
    expect(stalePerson.isSavedChanges()).toBeFalsy();
  });

  it("update with dirty primary key", async () => {
    await assertRaises([RecordNotUnique], {}, async () => {
      const person = await Person.find(1);
      person.id = 2;
      await person.saveBang();
    });

    const person = await Person.find(1);
    person.id = 42;
    await person.saveBang();

    expect(await Person.find(42)).toBeTruthy();
    await assertRaises([RecordNotFound], {}, () => Person.find(1));
  });

  it("delete with dirty primary key", async () => {
    const person = await Person.find(1);
    person.id = 2;
    await person.delete();

    expect(await Person.find(2)).toBeTruthy();
    await assertRaises([RecordNotFound], {}, () => Person.find(1));
  });

  it("destroy with dirty primary key", async () => {
    const person = await Person.find(1);
    person.id = 2;
    await person.destroy();

    expect(await Person.find(2)).toBeTruthy();
    await assertRaises([RecordNotFound], {}, () => Person.find(1));
  });

  it("explicit update lock column raise error", async () => {
    const person = await Person.find(people("michael").id);
    person.first_name = "Douglas Adams";
    person.lock_version = 42;
    expect(person.attributeChanged("lock_version")).toBeTruthy();
    await expect(person.save()).rejects.toThrow(StaleObjectError);
  });

  it("lock column name existing", async () => {
    const t1 = await LegacyThing.find(legacyThings("obtuse").id);
    const t2 = await LegacyThing.find(legacyThings("obtuse").id);
    expect(t1.version).toBe(0);
    expect(t2.version).toBe(0);
    t1.tps_report_number = 700;
    await t1.saveBang();
    expect(t1.version).toBe(1);
    expect(t2.version).toBe(0);
    t2.tps_report_number = 800;
    await expect(t2.saveBang()).rejects.toThrow(StaleObjectError);
  });

  it("lock column is mass assignable", async () => {
    const p1 = await Person.create({ first_name: "bianca" });
    expect(p1.lock_version).toBe(0);
    expect(p1.lock_version).toBe(new Person(p1.attributes).lock_version);
    p1.first_name = "bianca2";
    await p1.saveBang();
    expect(p1.lock_version).toBe(1);
    expect(p1.lock_version).toBe(new Person(p1.attributes).lock_version);
  });

  it("lock without default sets version to zero", async () => {
    const t1 = new LockWithoutDefault();
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();

    await t1.saveBang();
    await t1.reload();

    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBe(0);
  });

  it("touch existing lock without default should work with null in the database", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults(title) VALUES('title1')");
    const t1 = (await LockWithoutDefault.last())!;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();

    await t1.touch();

    expect(t1.lock_version).toBe(1);
    expect(t1.isChanged).toBeFalsy();
    expect(t1.isSavedChanges()).toBeTruthy();
    expect([...t1.savedChanges.keys()].sort()).toEqual(["lock_version", "updated_at"]);
  });

  it("update lock version to nil without validation or constraint raises error", async () => {
    const t1 = await LockWithoutDefault.createBang({ title: "title1" });
    await assertRaises([RuntimeError], { match: lockingColumnNilErrorMessage() }, () =>
      t1.update({ lock_version: null }),
    );
    await assertRaises([RuntimeError], { match: lockingColumnNilErrorMessage() }, () =>
      t1.updateBang({ lock_version: null }),
    );
  });

  it("update lock version to nil without validation raises", async () => {
    const person = await Person.find(1);
    await assertRaises([RuntimeError], { match: lockingColumnNilErrorMessage() }, () =>
      person.update({ lock_version: null }),
    );
    await assertRaises([RuntimeError], { match: lockingColumnNilErrorMessage() }, () =>
      person.updateBang({ lock_version: null }),
    );
  });

  it("update lock version to nil with validation does not raise runtime lock version error", async () => {
    const person = await LockVersionValidatedPerson.find(1);
    await assertNothingRaised(() => person.update({ lock_version: null }));

    expect(person.errors.get("lock_version")).toEqual(["is not a number"]);
  });

  it("update bang lock version to nil with validation does not raise runtime lock version error", async () => {
    const error = await assertRaises([RecordInvalid], {}, async () =>
      (await LockVersionValidatedPerson.find(1)).updateBang({ lock_version: null }),
    );

    expect(error.record.errors.get("lock_version")).toEqual(["is not a number"]);
  });

  it("touch stale object with lock without default", async () => {
    const t1 = await LockWithoutDefault.create({ title: "title1" });
    const staleObject = await LockWithoutDefault.find(t1.id);
    await t1.update({ title: "title2" });
    await expect(staleObject.touch()).rejects.toThrow(StaleObjectError);
    expect(staleObject.isSavedChanges()).toBeFalsy();
  });

  it("lock without default should work with null in the database", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults(title) VALUES('title1')");
    const t1 = (await LockWithoutDefault.last())!;
    const t2 = await LockWithoutDefault.find(t1.id);
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();
    expect(t2.lock_version).toBe(0);
    expect(t2.readAttributeBeforeTypeCast("lock_version")).toBeNull();
    t1.title = "new title1";
    t2.title = "new title2";
    await assertNothingRaised(() => t1.saveBang());
    expect(t1.lock_version).toBe(1);
    expect(t1.title).toBe("new title1");
    await expect(t2.saveBang()).rejects.toThrow(StaleObjectError);
    expect(t2.lock_version).toBe(0);
    expect(t2.title).toBe("new title2");
  });

  it("update with lock version without default should work on dirty value before type cast", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults(title) VALUES('title1')");
    const t1 = (await LockWithoutDefault.last())!;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();
    // eslint-disable-next-line no-self-assign -- mirrors Rails: t1.lock_version = t1.lock_version
    t1.lock_version = t1.lock_version;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBe(0);
    await assertNothingRaised(() => t1.updateBang({ title: "new title1" }));
    expect(t1.lock_version).toBe(1);
    expect(t1.title).toBe("new title1");
  });

  it("destroy with lock version without default should work on dirty value before type cast", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults(title) VALUES('title1')");
    const t1 = (await LockWithoutDefault.last())!;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();
    // eslint-disable-next-line no-self-assign -- mirrors Rails: t1.lock_version = t1.lock_version
    t1.lock_version = t1.lock_version;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBe(0);
    await assertNothingRaised(() => t1.destroyBang());
    expect(t1.isDestroyed()).toBeTruthy();
  });

  it("lock without default queries count", async () => {
    const t1 = await LockWithoutDefault.create({ title: "title1" });
    expect(t1.title).toBe("title1");
    expect(t1.lock_version).toBe(0);

    await assertQueriesCount(3, async () => {
      await t1.update({ title: "title2" });
    });

    await t1.reload();
    expect(t1.title).toBe("title2");
    expect(t1.lock_version).toBe(1);

    const t2 = new LockWithoutDefault({ title: "title1" });

    await assertQueriesCount(3, async () => {
      await t2.saveBang();
    });

    await t2.reload();
    expect(t2.title).toBe("title1");
    expect(t2.lock_version).toBe(0);
  });

  it("lock with custom column without default sets version to zero", async () => {
    const t1 = new LockWithCustomColumnWithoutDefault();
    expect(t1.custom_lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("custom_lock_version")).toBeNull();

    await t1.saveBang();
    await t1.reload();

    expect(t1.custom_lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("custom_lock_version")).toBe(0);
  });

  it("lock with custom column without default should work with null in the database", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults_cust(title) VALUES('title1')");
    const t1 = (await LockWithCustomColumnWithoutDefault.last())!;
    const t2 = await LockWithCustomColumnWithoutDefault.find(t1.id);
    expect(t1.custom_lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("custom_lock_version")).toBeNull();
    expect(t2.custom_lock_version).toBe(0);
    expect(t2.readAttributeBeforeTypeCast("custom_lock_version")).toBeNull();
    t1.title = "new title1";
    t2.title = "new title2";
    await assertNothingRaised(() => t1.saveBang());
    expect(t1.custom_lock_version).toBe(1);
    expect(t1.title).toBe("new title1");
    await expect(t2.saveBang()).rejects.toThrow(StaleObjectError);
    expect(t2.custom_lock_version).toBe(0);
    expect(t2.title).toBe("new title2");
  });

  it("lock with custom column without default queries count", async () => {
    const t1 = await LockWithCustomColumnWithoutDefault.create({ title: "title1" });
    expect(t1.title).toBe("title1");
    expect(t1.custom_lock_version).toBe(0);

    await assertQueriesCount(3, async () => {
      await t1.update({ title: "title2" });
    });

    await t1.reload();
    expect(t1.title).toBe("title2");
    expect(t1.custom_lock_version).toBe(1);

    const t2 = new LockWithCustomColumnWithoutDefault({ title: "title1" });

    await assertQueriesCount(3, async () => {
      await t2.saveBang();
    });

    await t2.reload();
    expect(t2.title).toBe("title1");
    expect(t2.custom_lock_version).toBe(0);
  });

  it("readonly attributes", async () => {
    class ReadonlyNameShip extends Ship {
      static {
        this.attrReadonly("name");
      }
    }
    expect(ReadonlyNameShip.readonlyAttributes).toEqual(["name"]);
    const s = await ReadonlyNameShip.create({ name: "unchangeable name" });
    await s.reload();
    expect(s.name).toBe("unchangeable name");
    await expect(s.update({ name: "changed name" })).rejects.toThrow(ReadonlyAttributeError);
    await s.reload();
    expect(s.name).toBe("unchangeable name");
  });

  it("quote table name reserved word references", async () => {
    const ref = await Reference.find(references("michael_magician").id);
    ref.favorite = !ref.favorite;
    expect(await ref.save()).toBeTruthy();
  });

  it("update without attributes does not only update lock version", async () => {
    await assertNothingRaised(async () => {
      const p1 = await Person.createBang({ first_name: "anika" });
      const lockVersion = p1.lock_version;
      await p1.save();
      await p1.reload();
      expect(p1.lock_version).toBe(lockVersion);
    });
  });

  const cmp = (a: unknown, b: unknown): number => (a as RubyTime).toR().cmp((b as RubyTime).toR());

  it("counter cache with touch and lock version", async () => {
    const car = await Car.createBang({});

    expect(car.wheels_count).toBe(0);
    expect(car.lock_version).toBe(0);

    let previouslyUpdatedAt = car.updated_at;
    let previouslyWheelsOwnedAt = car.wheels_owned_at;
    travel(1);
    try {
      await Wheel.createBang({ wheelable: car });
    } finally {
      travelBack();
    }

    await car.reload();
    expect(car.wheels_count).toBe(1);
    expect(car.lock_version).toBe(1);
    expect(cmp(car.updated_at, previouslyUpdatedAt)).toBeGreaterThan(0);
    expect(cmp(car.wheels_owned_at, previouslyWheelsOwnedAt)).toBeGreaterThan(0);

    previouslyUpdatedAt = car.updated_at;
    previouslyWheelsOwnedAt = car.wheels_owned_at;
    travel(2);
    try {
      await ((await car.wheels.first()) as any).update({ size: 42 });
    } finally {
      travelBack();
    }

    await car.reload();
    expect(car.wheels_count).toBe(1);
    expect(car.lock_version).toBe(2);
    expect(cmp(car.updated_at, previouslyUpdatedAt)).toBeGreaterThan(0);
    expect(cmp(car.wheels_owned_at, previouslyWheelsOwnedAt)).toBeGreaterThan(0);

    previouslyUpdatedAt = car.updated_at;
    previouslyWheelsOwnedAt = car.wheels_owned_at;
    travel(3);
    try {
      await ((await car.wheels.first()) as any).destroyBang();
    } finally {
      travelBack();
    }

    await car.reload();
    expect(car.wheels_count).toBe(0);
    expect(car.lock_version).toBe(3);
    expect(cmp(car.updated_at, previouslyUpdatedAt)).toBeGreaterThan(0);
    expect(cmp(car.wheels_owned_at, previouslyWheelsOwnedAt)).toBeGreaterThan(0);

    await car.wheels.push(await Wheel.createBang({}));
    expect(car.wheels_count).toBe(1);
    expect(car.lock_version).toBe(4);
    expect((car as any).attributeChanged("lock_version")).toBeFalsy();
    await assertNothingRaised(() => car.update({ name: "herbie" }));
  });

  it("polymorphic destroy with dependencies and lock version", async () => {
    const car = await Car.createBang({});

    const wheels = car.wheels;
    await assertDifference(
      () => wheels.count() as Promise<number>,
      1,
      null,
      async () => {
        await wheels.create({});
      },
    );
    await assertDifference(
      () => wheels.count() as Promise<number>,
      -1,
      null,
      async () => {
        await (await car.reload()).destroy();
      },
    );
    expect(car.isDestroyed()).toBeTruthy();
  });
  it("removing has and belongs to many associations upon destroy", async () => {
    const p = await RichPerson.createBang({ first_name: "Jon" });
    const proxy = p.treasures;
    await proxy.create({});
    assertNotEmpty(await proxy);
    await p.destroy();
    assertEmpty(await proxy);
    assertEmpty(
      await (
        await Base.leaseConnection()
      ).selectAll(`SELECT * FROM peoples_treasures WHERE rich_person_id = ${p.id}`),
    );
  });

  it("yaml dumping with lock column", async () => {
    const t1 = new LockWithoutDefault();
    const attrs = t1.attributes;
    const t2 = new LockWithoutDefault(attrs);
    expect(t1.attributes).toEqual(t2.attributes);
  });

  function lockingColumnNilErrorMessage(): string {
    return squish(`
      For optimistic locking, locking_column ('lock_version') can't be nil.
      Are you missing a default value or validation on 'lock_version'?
    `);
  }
});

describe("OptimisticLockingWithSchemaChangeTest", () => {
  const schemaChangeTests = [
    "increment counter updates lock version",
    "decrement counter updates lock version",
    "update counters updates lock version",
    "increment counter updates custom lock version",
    "decrement counter updates custom lock version",
    "update counters updates custom lock version",
    "destroy dependents",
    "destroy existing object with locking column value null in the database",
    "destroy stale object",
  ];
  const { people, legacyThings } = fixtures(["people", "legacyThings", "references"], {
    usesTransaction: schemaChangeTests,
  });

  async function addCounterColumnTo(model: typeof Base, col = "test_count"): Promise<void> {
    await ((await Base.leaseConnection()) as any).addColumn(model.tableName, col, "integer", {
      null: false,
      default: 0,
    });
    await model.resetColumnInformation();
  }
  async function removeCounterColumnFrom(model: typeof Base, col = "test_count"): Promise<void> {
    await ((await Base.leaseConnection()) as any).removeColumn(model.tableName, col);
    await model.resetColumnInformation();
  }

  async function counterTest(
    model: typeof Base,
    expectedCount: number,
    op: (id: unknown) => Promise<unknown>,
  ): Promise<void> {
    await addCounterColumnTo(model);
    try {
      const object = (await (model as any).first())!;
      expect(object.test_count).toBe(0);
      expect(object.readAttribute(model.lockingColumn)).toBe(0);
      await op(object.id);
      await object.reload();
      expect(object.test_count).toBe(expectedCount);
      expect(object.readAttribute(model.lockingColumn)).toBe(1);
    } finally {
      await removeCounterColumnFrom(model);
    }
  }

  void people;
  void legacyThings;

  it("increment counter updates lock version", async () => {
    await counterTest(Person, 1, (id) => Person.incrementCounter("test_count", id));
  });
  it("decrement counter updates lock version", async () => {
    await counterTest(Person, -1, (id) => Person.decrementCounter("test_count", id));
  });
  it("update counters updates lock version", async () => {
    await counterTest(Person, 1, (id) => Person.updateCounters(id, { test_count: 1 }));
  });
  it("increment counter updates custom lock version", async () => {
    await counterTest(LegacyThing, 1, (id) => LegacyThing.incrementCounter("test_count", id));
  });
  it("decrement counter updates custom lock version", async () => {
    await counterTest(LegacyThing, -1, (id) => LegacyThing.decrementCounter("test_count", id));
  });
  it("update counters updates custom lock version", async () => {
    await counterTest(LegacyThing, 1, (id) => LegacyThing.updateCounters(id, { test_count: 1 }));
  });

  it("destroy dependents", async () => {
    await addCounterColumnTo(Person, "personal_legacy_things_count");
    await PersonalLegacyThing.resetColumnInformation();
    await Person.loadSchema();
    await PersonalLegacyThing.loadSchema();

    try {
      const p1 = new Person({ first_name: "fjord" });
      await p1.saveBang();
      const t = new PersonalLegacyThing({ person: p1 });
      await t.saveBang();
      await p1.reload();
      expect(p1.readAttribute("personal_legacy_things_count")).toBe(1);
      expect(await p1.destroy()).toBeTruthy();
      expect(p1.isFrozen()).toBe(true);
      await assertRaises([RecordNotFound], {}, () => Person.find(p1.id));
      await assertRaises([RecordNotFound], {}, () => PersonalLegacyThing.find(t.id));
    } finally {
      await removeCounterColumnFrom(Person, "personal_legacy_things_count");
      await PersonalLegacyThing.resetColumnInformation();
    }
  });

  it("destroy existing object with locking column value null in the database", async () => {
    await (
      await Base.leaseConnection()
    ).execute("INSERT INTO lock_without_defaults(title) VALUES('title1')");
    const t1 = (await LockWithoutDefault.last())!;
    expect(t1.lock_version).toBe(0);
    expect(t1.readAttributeBeforeTypeCast("lock_version")).toBeNull();
    await t1.destroy();

    expect(t1.isDestroyed()).toBeTruthy();
  });

  it("destroy stale object", async () => {
    const t1 = await LockWithoutDefault.create({ title: "title1" });
    const staleObject = await LockWithoutDefault.find(t1.id);
    await t1.update({ title: "title2" });
    await expect(staleObject.destroyBang()).rejects.toThrow(StaleObjectError);
    expect(staleObject.isDestroyed()).toBeFalsy();
  });
});

describe("PessimisticLockingTest", () => {
  const { self, people } = fixtures(["people"], {
    usesTransaction: ["with lock sets isolation"],
  });

  beforeAll(() => {
    constSet(TopLevel, "Reader", Reader);
  });

  it("typical find with lock", async () => {
    await assertNothingRaised(async () => {
      await Person.transaction(async () => {
        await Person.all().lock().find(people("michael").id);
      });
    });
  });

  it.skipIf(adapterType === "postgres")("eager find with lock", async () => {
    await assertNothingRaised(async () => {
      await Person.transaction(async () => {
        await Person.includes(":readers").lock().find(people("michael").id);
      });
    });
  });

  it("lock does not raise when the object is not dirty", async () => {
    const person = await Person.find(people("michael").id);
    await assertNothingRaised(() => person.lockBang());
  });

  it("lock raises when the record is dirty", async () => {
    const person = await Person.find(people("michael").id);
    person.first_name = "fooman";
    const error = await assertRaises([RuntimeError], {}, () => person.lockBang());
    expect(error.message).toMatch(/Changed attributes: "first_name"/);
  });

  it("locking in after save callback", async () => {
    await assertNothingRaised(async () => {
      const frog = await Frog.create({ name: "Old Frog" });
      frog.name = "New Frog";
      await assertNotDeprecated(deprecator(), async () => {
        await frog.saveBang();
      });
    });
  });

  it("with lock commits transaction", async () => {
    const person = await Person.find(people("michael").id);
    await person.withLock(async () => {
      person.first_name = "fooman";
      await person.saveBang();
    });
    const reloaded = await Person.find(person.id);
    expect(reloaded.first_name).toBe("fooman");
  });

  it("with lock rolls back transaction", async () => {
    const person = await Person.find(people("michael").id);
    const old = person.first_name;
    try {
      await person.withLock(async () => {
        person.first_name = "fooman";
        await person.saveBang();
        throw new Error("oops");
      });
    } catch {}
    const reloaded = await Person.find(person.id);
    expect(reloaded.first_name).toBe(old);
  });

  it("with lock configures transaction", async () => {
    const adapter = (await Base.leaseConnection()) as any;
    const p = await Person.find(people("michael").id);
    await Person.transaction(async () => {
      const outerTx = adapter.transactionManager.currentTransaction;
      expect(outerTx.joinable).toBe(true);
      await p.withLock({ requiresNew: true, joinable: false }, async () => {
        const innerTx = adapter.transactionManager.currentTransaction;
        expect(innerTx).not.toBe(outerTx);
        expect(innerTx.joinable).toBe(false);
      });
    });
  });

  it.skipIf(adapterType !== "postgres")("lock sending custom lock statement", async () => {
    await Person.transaction(async () => {
      const person = await Person.find(people("michael").id);
      await self().assertQueriesMatch(/LIMIT \$?\d FOR SHARE NOWAIT/, {}, async () => {
        await person.lockBang("FOR SHARE NOWAIT");
      });
    });
  });

  it.skipIf(adapterType !== "postgres")("with lock sets isolation", async () => {
    const adapter = (await Base.leaseConnection()) as any;
    const person = await Person.find(people("michael").id);
    await person.withLock({ isolation: ":read_uncommitted" }, async () => {
      const currentTransaction = adapter.transactionManager.currentTransaction;
      expect(currentTransaction.isolationLevel).toBe(":read_uncommitted");
    });
  });

  it.skipIf(adapterType !== "postgres")("with lock locks with no args", async () => {
    const p = await Person.find(people("michael").id);
    await self().assertQueriesMatch(/LIMIT \$?\d FOR UPDATE/i, {}, async () => {
      await p.withLock(async () => {});
    });
  });

  // PERMANENT-SKIP: thread-based concurrency. Rails' `duel` spawns two
  it.skip("no locks no wait", () => {});
});

describe("PessimisticLockingWhilePreventingWritesTest", () => {
  const CUSTOM_LOCK = currentAdapter("SQLite3Adapter") ? "FOR UPDATE" : "FOR SHARE";

  fixtures(["people"]);

  it("lock when not preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await assertNothingRaised(async () => {
      await person.lockBang();
    });
  });

  it("lock when preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await person.lockBang();
      });
    });
  });

  it("lock when not preventing writes nested", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await Base.whilePreventingWrites(async () => {
        await assertNothingRaised(async () => {
          await person.lockBang();
        });
      }, false);
    });
  });

  it("custom lock when preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await person.lockBang(CUSTOM_LOCK);
      });
    });
  });

  it("with lock when not preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await assertNothingRaised(async () => {
      await person.withLock(async () => {});
    });
  });

  it("with lock when preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await person.withLock(async () => {});
      });
    });
  });

  it("with lock when not preventing writes nested", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await Base.whilePreventingWrites(async () => {
        await assertNothingRaised(async () => {
          await person.withLock(async () => {});
        });
      }, false);
    });
  });

  it("custom with lock when preventing writes", async () => {
    const person = (await Person.lastBang()) as Person;
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await person.withLock(CUSTOM_LOCK, async () => {});
      });
    });
  });

  it("relation lock when not preventing writes", async () => {
    await assertNothingRaised(async () => {
      await Person.lock().findBy({ id: 1 });
    });
  });

  it("relation lock when preventing writes", async () => {
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await Person.lock().findBy({ id: 1 });
      });
    });
  });

  it("relation lock when not preventing writes nested", async () => {
    await Base.whilePreventingWrites(async () => {
      await Base.whilePreventingWrites(async () => {
        await assertNothingRaised(async () => {
          await Person.lock().findBy({ id: 1 });
        });
      }, false);
    });
  });

  it("custom relation lock when preventing writes", async () => {
    await Base.whilePreventingWrites(async () => {
      await assertRaises([ReadOnlyError], {}, async () => {
        await Person.lock(CUSTOM_LOCK).findBy({ id: 1 });
      });
    });
  });
});
