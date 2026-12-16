import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Time as RubyTime } from "@blazetrails/date";
import { assertInDelta, assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { travel, travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { Base } from "../../lib/index.js";
import { days } from "@blazetrails/activesupport";
import { CpkBook, CpkOrder } from "../models/cpk.js";
import { fixtures } from "../support/use-fixtures.js";
import {
  Developer,
  DeveloperCalledJamis,
  DevWithAfterTouch,
  MutatingSaveKlass,
  MutatingUpdateKlass,
  NonMutatingUpdateKlass,
} from "../models/developer.js";
import { Owner, InvalidOwner } from "../models/owner.js";
import { Pet, PetTouchHappyAt, PetCounterCacheTouch } from "../models/pet.js";
import { Toy, ToyTouchPet } from "../models/toy.js";
import { Car } from "../models/car.js";
import { Task } from "../models/task.js";
import { WheelPolymorphicTouch } from "../models/wheel.js";
import {
  PersonWithTimestampInCreate,
  PersonWithTimestampInUpdate,
  PersonWithTimestampInSave,
} from "../models/person.js";

constSet(TopLevel, "Developer", Developer);
constSet(TopLevel, "DeveloperCalledJamis", DeveloperCalledJamis);
constSet(TopLevel, "Owner", Owner);
constSet(TopLevel, "Pet", Pet);
constSet(TopLevel, "Toy", Toy);
constSet(TopLevel, "Car", Car);
constSet(TopLevel, "Task", Task);

describe("TimestampTest", () => {
  const { developers, owners, pets, toys, cars, tasks } = fixtures([
    "developers",
    "owners",
    "pets",
    "toys",
    "cars",
    "tasks",
  ]);

  let developer: Developer;
  let owner: Owner;
  let previouslyUpdatedAt: RubyTime;

  beforeEach(async () => {
    developer = await Developer.find(developers("david").id);
    owner = await Owner.find((owners("blackbeard") as any).readAttribute("owner_id"));
    const prevMonth = RubyTime.now().minus(30 * 24 * 3600) as RubyTime;
    await developer.updateColumns({ legacy_updated_at: prevMonth, legacy_updated_on: prevMonth });
    previouslyUpdatedAt = developer.legacy_updated_at as RubyTime;
  });

  it("saving a changed record updates its timestamp", async () => {
    developer.name = "Jack Bauer";
    await developer.save();
    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
  });

  it("saving a unchanged record doesnt update its timestamp", async () => {
    await developer.save();
    expect(developer.legacy_updated_at).toEqual(previouslyUpdatedAt);
  });

  it("touching a record updates its timestamp", async () => {
    const previousSalary = developer.salary as number;
    developer.salary = previousSalary + 10000;
    await developer.touch();

    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
    expect(developer.salary).toBe(previousSalary + 10000);
    expect(developer.attributeChanged("salary")).toBeTruthy();
    expect(developer.isChanged).toBeTruthy();
    expect(developer.changedAttributeNamesToSave).toEqual(["salary"]);
    expect((developer as any).isSavedChanges()).toBeTruthy();
    expect([...developer.savedChanges.keys()].sort()).toEqual([
      "legacy_updated_at",
      "legacy_updated_on",
    ]);

    await developer.reload();
    expect(developer.salary).toBe(previousSalary);
  });

  it("touching a record with default scope that excludes it updates its timestamp", async () => {
    const dev = developer.becomes(DeveloperCalledJamis);
    await dev.touch();

    expect(dev.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
    expect(dev.isChanged).toBeFalsy();
    expect((dev as any).isSavedChanges()).toBeTruthy();
    expect([...dev.savedChanges.keys()].sort()).toEqual(["legacy_updated_at", "legacy_updated_on"]);

    await dev.reload();
    expect(dev.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
  });

  it("saving when record timestamps is false doesnt update its timestamp", async () => {
    (Developer as any).recordTimestamps = false;
    try {
      developer.name = "John Smith";
      await developer.save();
      expect(developer.legacy_updated_at).toEqual(previouslyUpdatedAt);
    } finally {
      (Developer as any).recordTimestamps = true;
    }
  });

  it("saving when instance record timestamps is false doesnt update its timestamp", async () => {
    (developer as any).recordTimestamps = false;
    expect((Developer as any).recordTimestamps).toBeTruthy();

    developer.name = "John Smith";
    await developer.save();

    expect(developer.legacy_updated_at).toEqual(previouslyUpdatedAt);
  });

  it("touching updates timestamp with given time", async () => {
    const previouslyUpdatedAt2 = developer.legacy_updated_at as RubyTime;
    const newTime = RubyTime.utc(2015, 2, 16, 0, 0, 0);
    await developer.touch({ time: newTime });

    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt2);
    const updatedAt = developer.legacy_updated_at as RubyTime;
    expect(updatedAt.toF()).toBe(newTime.toF());
  });

  it("touching an attribute updates timestamp", async () => {
    const previousCreatedAt = developer.legacy_created_at as RubyTime;
    travel(1);
    try {
      await developer.touch("legacy_created_at");
    } finally {
      travelBack();
    }

    expect(developer.attributeChanged("legacy_created_at")).toBeFalsy();
    expect(developer.isChanged).toBeFalsy();
    expect(developer.legacy_created_at).not.toEqual(previousCreatedAt);
    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
  });

  it("touching update at attribute as symbol updates timestamp", async () => {
    travel(1);
    try {
      await developer.touch("legacy_updated_at");
    } finally {
      travelBack();
    }

    expect(developer.attributeChanged("legacy_updated_at")).toBeFalsy();
    expect(developer.isChanged).toBeFalsy();
    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt);
  });

  it("touching an attribute updates it", async () => {
    const task = await Task.find(tasks("first_task").id);
    const previousValue = task.ending;
    await task.touch("ending");
    expect(task.ending).not.toEqual(previousValue);
    assertInDelta(RubyTime.now().toF(), (task.ending as RubyTime).toF(), 1);
  });

  it("touching an attribute updates timestamp with given time", async () => {
    const previouslyUpdatedAt2 = developer.legacy_updated_at as RubyTime;
    const previousCreatedAt = developer.legacy_created_at as RubyTime;
    const newTime = RubyTime.utc(2015, 2, 16, 4, 54, 0);
    await developer.touch("legacy_created_at", { time: newTime });

    expect(developer.legacy_created_at).not.toEqual(previousCreatedAt);
    expect(developer.legacy_updated_at).not.toEqual(previouslyUpdatedAt2);
    const createdAt = developer.legacy_created_at as RubyTime;
    const updatedAt = developer.legacy_updated_at as RubyTime;
    expect(createdAt.toF()).toBe(newTime.toF());
    expect(updatedAt.toF()).toBe(newTime.toF());
  });

  it("touching many attributes updates them", async () => {
    const task = await Task.find(tasks("first_task").id);
    const previousStarting = task.starting;
    const previousEnding = task.ending;
    await task.touch("starting", "ending");

    expect(task.starting).not.toEqual(previousStarting);
    expect(task.ending).not.toEqual(previousEnding);
    assertInDelta(RubyTime.now().toF(), (task.starting as RubyTime).toF(), 1);
    assertInDelta(RubyTime.now().toF(), (task.ending as RubyTime).toF(), 1);
  });

  it("touching a record without timestamps is unexceptional", async () => {
    const car = await Car.find(cars("honda").id);
    await assertNothingRaised(async () => {
      await car.touch();
    });
  });

  it("touching a no touching object", async () => {
    await Developer.noTouching(async () => {
      expect(developer.isNoTouching()).toBeTruthy();
      expect(owner.isNoTouching()).toBeFalsy();
      await developer.touch();
    });

    expect(developer.isNoTouching()).toBeFalsy();
    expect(owner.isNoTouching()).toBeFalsy();
    expect(developer.legacy_updated_at).toEqual(previouslyUpdatedAt);
  });

  it("touching related objects", async () => {
    const ownerForTest = await Owner.find((owners("blackbeard") as any).readAttribute("owner_id"));
    const previouslyOwnerUpdatedAt = ownerForTest.updated_at as RubyTime;

    await Owner.noTouching(async () => {
      const pet = await Pet.find((pets("parrot") as any).readAttribute("pet_id"));
      await pet.touch();
    });

    expect(ownerForTest.updated_at).toEqual(previouslyOwnerUpdatedAt);
  });

  it("global no touching", async () => {
    await Base.noTouching(async () => {
      expect(developer.isNoTouching()).toBeTruthy();
      expect(owner.isNoTouching()).toBeTruthy();
      await developer.touch();
    });

    expect(developer.isNoTouching()).toBeFalsy();
    expect(owner.isNoTouching()).toBeFalsy();
    expect(developer.legacy_updated_at).toEqual(previouslyUpdatedAt);
  });

  it("no touching threadsafe", async () => {
    await Developer.noTouching(async () => {
      expect(developer.isNoTouching()).toBeTruthy();
    });
    expect(developer.isNoTouching()).toBeFalsy();
  });

  it("no touching with callbacks", async () => {
    const dev = await DevWithAfterTouch.find(developers("david").id);
    await DevWithAfterTouch.noTouching(async () => {
      await dev.touch();
      expect(dev.afterTouchCalled).toBeFalsy();
    });
  });

  it("saving an unchanged record with a mutating before save callback updates its timestamp", async () => {
    const dev = await MutatingSaveKlass.create({});
    const previousUpdatedAt = dev.legacy_updated_at as RubyTime;
    const previousName = dev.name;

    travel(1);
    try {
      await dev.save();
    } finally {
      travelBack();
    }

    expect(dev.name).not.toBe(previousName);
    expect(dev.legacy_updated_at).not.toEqual(previousUpdatedAt);
  });

  it("saving an unchanged record with a mutating before update callback updates its timestamp", async () => {
    const dev = await MutatingUpdateKlass.create({});
    const previousUpdatedAt = dev.legacy_updated_at as RubyTime;
    const previousName = dev.name;

    travel(1);
    try {
      await dev.save();
    } finally {
      travelBack();
    }

    await dev.reload();

    expect(dev.name).not.toBe(previousName);
    expect(dev.legacy_updated_at).not.toEqual(previousUpdatedAt);
  });

  it("saving an unchanged record with a non mutating before update callback does not update its timestamp", async () => {
    const dev = await NonMutatingUpdateKlass.create({});
    const previousUpdatedAt = dev.legacy_updated_at as RubyTime;

    travel(1);
    try {
      await dev.save();
    } finally {
      travelBack();
    }

    await dev.reload();

    expect(dev.legacy_updated_at).toEqual(previousUpdatedAt);
  });

  it("saving a record with a belongs to that specifies touching the parent should update the parent updated at", async () => {
    const pet = await Pet.find((pets("parrot") as any).readAttribute("pet_id"));
    const petOwner = await pet.owner;
    const previousOwnerUpdatedAt = (petOwner as Owner).updated_at as RubyTime;

    travel(1);
    try {
      pet.name = "Fluffy the Third";
      await pet.save();
    } finally {
      travelBack();
    }

    const reloadedPet = await Pet.find(pet.pet_id);
    const updatedOwner = await reloadedPet.owner;
    expect((updatedOwner as Owner).updated_at).not.toEqual(previousOwnerUpdatedAt);
  });

  it("destroying a record with a belongs to that specifies touching the parent should update the parent updated at", async () => {
    const pet = await Pet.find((pets("parrot") as any).readAttribute("pet_id"));
    const petOwner = await pet.owner;
    const previousOwnerUpdatedAt = (petOwner as Owner).updated_at as RubyTime;

    travel(1);
    try {
      await pet.destroy();
    } finally {
      travelBack();
    }

    const refreshedOwner = await Owner.find(
      (owners("blackbeard") as any).readAttribute("owner_id"),
    );
    expect(refreshedOwner.updated_at).not.toEqual(previousOwnerUpdatedAt);
  });

  it("saving a new record belonging to invalid parent with touch should not raise exception", async () => {
    const pet = new Pet({ owner: new InvalidOwner() });
    await pet.save();

    expect((pet as any).owner.isNewRecord()).toBeTruthy();
  });

  it("saving a record with a belongs to that specifies touching a specific attribute the parent should update that attribute", async () => {
    const pet = await PetTouchHappyAt.find((pets("parrot") as any).readAttribute("pet_id"));
    const ownerInst = await (pet as any).owner;
    const previousOwnerHappyAt = ownerInst.happy_at;

    pet.name = "Fluffy the Third";
    await pet.save();

    expect(ownerInst.happy_at).not.toEqual(previousOwnerHappyAt);
  });

  it("touching a record with a belongs to that uses a counter cache should update the parent", async () => {
    const pet = await PetCounterCacheTouch.find((pets("parrot") as any).readAttribute("pet_id"));
    const ownerInst = await (pet as any).owner;
    const threeDAgo = RubyTime.now().minus(3 * 86400);
    await ownerInst.updateColumns({ happy_at: threeDAgo });
    const previousOwnerUpdatedAt = ownerInst.updated_at as RubyTime;

    travel(1);
    try {
      pet.name = "I'm a parrot";
      await pet.save();
    } finally {
      travelBack();
    }

    expect(ownerInst.updated_at).not.toEqual(previousOwnerUpdatedAt);
  });

  it("touching a record touches parent record and grandparent record", async () => {
    const toy = await ToyTouchPet.find((toys("bone") as any).readAttribute("toy_id"));
    const pet = await (toy as any).pet;
    const ownerInst = await pet.owner;
    const time = RubyTime.now().minus(3 * 86400);

    await ownerInst.updateColumns({ updated_at: time });
    await toy.touch();
    await ownerInst.reload();

    expect(ownerInst.updated_at).not.toEqual(time);
  });

  it("touching a record touches polymorphic record", async () => {
    const toy = (await Toy.find((toys("bone") as any).readAttribute("toy_id"))) as any;
    const time = RubyTime.now().minus(3 * 86400);
    await toy.updateColumns({ updated_at: time });

    const wheel = new WheelPolymorphicTouch() as any;
    wheel.wheelable = toy;
    await wheel.save();
    await wheel.touch();

    expect(toy.updated_at).not.toEqual(time);
  });

  it("changing parent of a record touches both new and old parent record", async () => {
    const toy1 = (await ToyTouchPet.find((toys("bone") as any).readAttribute("toy_id"))) as any;
    const oldPet = await toy1.pet;

    const toy2 = (await ToyTouchPet.find((toys("doll") as any).readAttribute("toy_id"))) as any;
    const newPet = await toy2.pet;
    const time = RubyTime.now().minus(3 * 86400);

    await oldPet.updateColumns({ updated_at: time });
    await newPet.updateColumns({ updated_at: time });

    toy1.pet = newPet;
    await toy1.save();

    await oldPet.reload();
    await newPet.reload();

    expect(oldPet.updated_at).not.toEqual(time);
    expect(newPet.updated_at).not.toEqual(time);
  });

  it("changing parent of a record touches both new and old polymorphic parent record changes within same class", async () => {
    const car1 = await Car.find(cars("honda").id);
    const car2 = await Car.find(cars("zyke").id);

    const wheel = (await WheelPolymorphicTouch.create({ wheelable: car1 })) as any;

    const time = RubyTime.now().minus(3 * 86400);

    await car1.updateColumns({ updated_at: time });
    await car2.updateColumns({ updated_at: time });

    wheel.wheelable = car2;
    await wheel.save();

    expect((await Car.find(car1.id)).updated_at).not.toEqual(time);
    expect((await Car.find(car2.id)).updated_at).not.toEqual(time);
  });

  it("changing parent of a record touches both new and old polymorphic parent record changes with other class", async () => {
    const car = await Car.find(cars("honda").id);
    const toy = (await Toy.find((toys("bulbuli") as any).readAttribute("toy_id"))) as any;

    const wheel = (await WheelPolymorphicTouch.create({ wheelable: car })) as any;

    const time = RubyTime.now().minus(3 * 86400);

    await car.updateColumns({ updated_at: time });
    await toy.updateColumns({ updated_at: time });

    wheel.wheelable = toy;
    await wheel.save();

    expect((await Car.find(car.id)).updated_at).not.toEqual(time);
    expect((await Toy.find(toy.toy_id)).updated_at).not.toEqual(time);
  });

  it("clearing association touches the old record", async () => {
    const toy = (await ToyTouchPet.find((toys("bone") as any).readAttribute("toy_id"))) as any;
    const pet = await toy.pet;
    const time = RubyTime.now().minus(3 * 86400);

    await pet.updateColumns({ updated_at: time });

    toy.pet = null;
    await toy.save();

    await pet.reload();

    expect(pet.updated_at).not.toEqual(time);
  });

  it("timestamp column values are present in create callbacks", async () => {
    const person = await PersonWithTimestampInCreate.create({ first_name: "David" });
    expect((person as any).born_at).not.toBeNull();
  });

  it("timestamp column values are present in update callbacks", async () => {
    const person = await PersonWithTimestampInUpdate.create({ first_name: "David" });
    await person.update({ first_name: "John" });
    expect((person as any).born_at).not.toBeNull();
  });

  it("timestamp column values are present in save callbacks", async () => {
    const person = await PersonWithTimestampInSave.create({ first_name: "David" });
    expect((person as any).born_at).not.toBeNull();
  });

  it("timestamp attributes for create in model", async () => {
    const toy = await Toy.find((toys("bone") as any).readAttribute("toy_id"));
    expect((toy as any).timestampAttributesForCreateInModel()).toEqual(["created_at"]);
  });

  it("timestamp attributes for update in model", async () => {
    const toy = await Toy.find((toys("bone") as any).readAttribute("toy_id"));
    expect((toy as any).timestampAttributesForUpdateInModel()).toEqual(["updated_at"]);
  });

  it("all timestamp attributes in model", async () => {
    const toy = await Toy.find((toys("bone") as any).readAttribute("toy_id"));
    expect((toy as any).allTimestampAttributesInModel()).toEqual(["created_at", "updated_at"]);
  });

  it("saving cpk record with touching should touch parent", async () => {
    const order = await CpkOrder.createBang({ id: [1, 2] });
    const book = await CpkBook.createBang({ id: [3, 4], order });

    const time = (days(3).ago() as RubyTime).atBeginningOfHour();
    await order.updateColumns({ updated_at: time });

    await travel(1, {}, () => book.updateBang({ title: "Updated Title" }));

    expect((await order.reload()).updated_at).not.toEqual(time);
  });

  it("destroying cpk record with touching should touch parent", async () => {
    const order = await CpkOrder.createBang({ id: [1, 2] });
    const book = await CpkBook.createBang({ id: [3, 4], order });

    const time = (days(3).ago() as RubyTime).atBeginningOfHour();
    await order.updateColumns({ updated_at: time });

    await travel(1, {}, () => book.destroy());

    expect((await order.reload()).updated_at).not.toEqual(time);
  });

  it("changing cpk parent touches both new and old parent when one fk component changes", async () => {
    const oldOrder = await CpkOrder.createBang({ id: [1, 2] });
    const newOrder = await CpkOrder.createBang({ id: [1, 3] });
    const book = await CpkBook.createBang({ id: [3, 4], order: oldOrder });

    const time = (days(3).ago() as RubyTime).atBeginningOfHour();
    await oldOrder.updateColumns({ updated_at: time });
    await newOrder.updateColumns({ updated_at: time });

    await travel(1, {}, () => book.updateBang({ order: newOrder }));

    expect((await oldOrder.reload()).updated_at).not.toEqual(time);
    expect((await newOrder.reload()).updated_at).not.toEqual(time);
  });

  it("changing cpk parent touches both new and old parent when all fk components change", async () => {
    const oldOrder = await CpkOrder.createBang({ id: [1, 2] });
    const newOrder = await CpkOrder.createBang({ id: [3, 4] });
    const book = await CpkBook.createBang({ id: [3, 4], order: oldOrder });

    const time = (days(3).ago() as RubyTime).atBeginningOfHour();
    await oldOrder.updateColumns({ updated_at: time });
    await newOrder.updateColumns({ updated_at: time });

    await travel(1, {}, () => book.updateBang({ order: newOrder }));

    expect((await oldOrder.reload()).updated_at).not.toEqual(time);
    expect((await newOrder.reload()).updated_at).not.toEqual(time);
  });
});

describe("TimestampsWithoutTransactionTest", () => {
  fixtures({}, { useTransactionalTests: false });

  afterEach(async () => {
    await (
      await Base.leaseConnection()
    ).dropTable("timestamp_attribute_posts", "foos", { ifExists: true });
  });

  it("do not write timestamps on save if they are not attributes", async () => {
    await (
      await Base.leaseConnection()
    ).createTable("timestamp_attribute_posts", { force: true }, (t) => {});

    class TimestampAttributePost extends Base {
      static {
        this.tableName = "timestamp_attribute_posts";
        this.attribute("created_at", "datetime");
        this.attribute("updated_at", "datetime");
      }
      created_at: unknown = null;
      updated_at: unknown = null;
    }
    await TimestampAttributePost.loadSchema();

    const post = new TimestampAttributePost({ id: 1 });
    await post.save();
    expect(post.created_at).toBeNull();
    expect(post.updated_at).toBeNull();
  });

  it("index is created for both timestamps", async () => {
    await (
      await Base.leaseConnection()
    ).createTable("foos", { force: true }, (t) => {
      t.timestamps({ null: true, index: true });
    });

    const indexes = (await (await Base.leaseConnection()).indexes("foos")) as {
      columns: string[];
    }[];
    const columns = indexes.flatMap((i) => i.columns).sort();
    expect(columns).toEqual(["created_at", "updated_at"]);

    await (await Base.leaseConnection()).dropTable("foos");
  });
});
