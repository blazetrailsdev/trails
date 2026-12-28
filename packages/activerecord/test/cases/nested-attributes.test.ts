import { DescendantsTracker } from "@blazetrails/activesupport";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import "../models/dats.js";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import {
  assertDeprecatedAssociation,
  assertNotDeprecatedAssociation,
  contextForMethod,
} from "../support/deprecated-associations-test-helpers.js";
import { DATSCar } from "../models/dats/car.js";
import { Base, RecordNotFound, REJECT_ALL_BLANK_PROC, TooManyRecords } from "../../lib/index.js";
import { ArgumentError, UnknownAttributeError } from "@blazetrails/activemodel";
import { fixtures } from "../support/use-fixtures.js";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import { Human } from "../models/human.js";
import { Interest } from "../models/interest.js";
import { Owner } from "../models/owner.js";
import { Pet } from "../models/pet.js";
import { CpkBook, CpkChapter, CpkOrder } from "../models/cpk.js";
import { Bird } from "../models/bird.js";
import { Pirate } from "../models/pirate.js";
import { Ship } from "../models/ship.js";
import { ShipPart } from "../models/ship-part.js";
import { Treasure } from "../models/treasure.js";
import { Parrot } from "../models/parrot.js";
import { Developer } from "../models/developer.js";
import { Guitar } from "../models/guitar.js";
import { TuningPeg } from "../models/tuning-peg.js";
import { Entry } from "../models/entry.js";
import { Message } from "../models/message.js";
import {
  assertDifference,
  assertNoDifference,
  assertEmpty,
  assertRaise,
  assertNothingRaised,
  assertRespondTo,
} from "@blazetrails/activesupport/testing/assertions";
import { repairValidations } from "./validations-repair-helper.js";
import { assertNoQueries, assertQueriesCount } from "../../lib/testing/query-assertions.js";

type ExtraFixtures = Record<string, readonly [typeof Base, Record<string, unknown>]>;
function coreFixtures(extra: ExtraFixtures = {}) {
  return fixtures({
    pirates: [Pirate, {}],
    ships: [Ship, {}],
    birds: [Bird, {}],
    parrots: [Parrot, {}],
    treasures: [Treasure, {}],
    ship_parts: [ShipPart, {}],
    developers: [Developer, {}],
    humans: [Human, {}],
    interests: [Interest, {}],
    ...extra,
  });
}

async function shipOf(pirate: Pirate): Promise<Ship | null> {
  return (await pirate.association("ship").loadTarget()) as Ship | null;
}

async function pirateOf(ship: Ship): Promise<Pirate | null> {
  return (await ship.association("pirate").loadTarget()) as Pirate | null;
}

describe("TestNestedAttributesInGeneral", () => {
  coreFixtures({
    cpk_orders: [CpkOrder, {}],
    cpk_books: [CpkBook, {}],
    cpk_chapters: [CpkChapter, {}],
  });

  function resetShipConfig(): void {
    Pirate.acceptsNestedAttributesFor("ship", {
      allowDestroy: true,
      rejectIf: isEmpty,
    });
  }

  it("base should have an empty nested attributes options", () => {
    class Plain extends Base {}
    expect(Plain.nestedAttributesOptions).toEqual({});
  });

  it("should add a proc to nested attributes options", () => {
    const options = Pirate.nestedAttributesOptions;
    expect(options.birdsWithRejectAllBlank.rejectIf).toBe(REJECT_ALL_BLANK_PROC);
    for (const name of ["parrots", "birds"]) {
      expect(options[name].rejectIf).toBeInstanceOf(Function);
    }
  });

  it("should not build a new record using reject all even if destroy is given", async () => {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).setBirdsWithRejectAllBlankAttributes([
      { name: "", color: "", _destroy: "0" },
    ]);
    await pirate.saveBang();
    assertEmpty(await (pirate as any).birdsWithRejectAllBlank.toArray());
  });

  it("should not build a new record if reject all blank returns false", async () => {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).setBirdsWithRejectAllBlankAttributes([{ name: "", color: "" }]);
    await pirate.saveBang();
    assertEmpty(await (pirate as any).birdsWithRejectAllBlank.toArray());
  });

  it("should build a new record if reject all blank does not return false", async () => {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).setBirdsWithRejectAllBlankAttributes([{ name: "Tweetie", color: "" }]);
    await pirate.saveBang();
    const birds = (await (pirate as any).birdsWithRejectAllBlank.toArray()) as Bird[];
    expect(birds.length).toBe(1);
    expect(birds[0].name).toBe("Tweetie");
  });

  it("should raise an ArgumentError for non existing associations", async () => {
    const exception = await assertRaise([ArgumentError], {}, () =>
      Pirate.acceptsNestedAttributesFor("honesty"),
    );
    expect(exception.message).toBe(
      "No association found for name `honesty'. Has it been defined yet?",
    );
  });

  it("should raise an UnknownAttributeError for non existing nested attributes", async () => {
    resetShipConfig();
    const exception = await assertRaise([UnknownAttributeError], {}, async () => {
      const pirate = new Pirate({ catchphrase: "Arr" });
      await (pirate as any).setShipAttributes({ sail: true });
      await pirate.save();
    });
    expect(exception.message).toMatch("unknown attribute 'sail' for Ship.");
  });

  it("should disable allow destroy by default", async () => {
    Pirate.acceptsNestedAttributesFor("ship");
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    const ship = await (pirate as any).createShip({ name: "Nights Dirty Lightning" });
    await pirate.update({ ship_attributes: { _destroy: true, id: ship.id } });
    await assertNothingRaised(
      async () => (await (pirate.association("ship") as any).reload()).target,
    );
    resetShipConfig();
  });

  it("a model should respond to underscore destroy and return if it is marked for destruction", async () => {
    const ship = await Ship.createBang({ name: "Nights Dirty Lightning" });
    expect(ship.markedForDestruction()).toBeFalsy();
    ship.markForDestruction();
    expect(ship.markedForDestruction()).toBeTruthy();
  });

  it("reject if method without arguments", async () => {
    Pirate.acceptsNestedAttributesFor("ship", { rejectIf: "isNewRecord" });
    const pirate = new Pirate({ catchphrase: "Stop wastin' me time" });
    await (pirate as any).setShipAttributes({ name: "Black Pearl" });
    await assertNoDifference(
      () => Ship.count(),
      null,
      () => pirate.saveBang(),
    );
    resetShipConfig();
  });

  it("reject if method with arguments", async () => {
    Pirate.acceptsNestedAttributesFor("ship", { rejectIf: "rejectEmptyShipsOnCreate" });

    const pirate = new Pirate({ catchphrase: "Stop wastin' me time" });
    await (pirate as any).setShipAttributes({ name: "Red Pearl", _reject_me_if_new: true });
    await assertNoDifference(
      () => Ship.count(),
      null,
      () => pirate.saveBang(),
    );

    await (pirate as any).setShipAttributes({ name: "Red Pearl", _reject_me_if_new: true });
    await assertDifference(
      () => Ship.count(),
      1,
      null,
      () => pirate.saveBang(),
    );
    resetShipConfig();
  });

  it("allows class to override setter and call super", async () => {
    class MeanPirate extends Pirate {}
    constSet(TopLevel, "MeanPirate", MeanPirate);
    MeanPirate.acceptsNestedAttributesFor("parrot");
    const proto = MeanPirate.prototype as unknown as Record<string, unknown>;
    const original = proto["setParrotAttributes"] as (
      attrs: Record<string, unknown>,
    ) => Promise<void>;
    proto["setParrotAttributes"] = function (this: unknown, attrs: Record<string, unknown>) {
      return original.call(this, { ...attrs, color: "blue" });
    };

    const meanPirate = new MeanPirate();
    await (meanPirate as any).setParrotAttributes({ name: "James" });
    const target = (meanPirate.association("parrot") as any).target;
    expect(target.readAttribute("name")).toBe("James");
    expect(target.color).toBe("blue");
  });

  it("accepts nested attributes for can be overridden in subclasses", async () => {
    Pirate.acceptsNestedAttributesFor("parrot");
    class MeanPirate extends Pirate {}
    constSet(TopLevel, "MeanPirate", MeanPirate);
    MeanPirate.acceptsNestedAttributesFor("parrot");

    const meanPirate = new MeanPirate();
    await (meanPirate as any).setParrotAttributes({ name: "James" });
    const target = (meanPirate.association("parrot") as any).target;
    expect(target.readAttribute("name")).toBe("James");
  });

  it("reject if with indifferent keys", async () => {
    Pirate.acceptsNestedAttributesFor("ship", { rejectIf: (a) => !hashAref(a, "name") });
    const pirate = new Pirate({ catchphrase: "Stop wastin' me time" });
    await (pirate as any).setShipAttributes({ name: "Hello Pearl" });
    await assertDifference(
      () => Ship.count(),
      1,
      null,
      () => pirate.saveBang(),
    );
    resetShipConfig();
  });

  it("reject if with a proc which returns true always for has one", async () => {
    Pirate.acceptsNestedAttributesFor("ship", { rejectIf: () => true });
    const pirate = await Pirate.create({ catchphrase: "Stop wastin' me time" });
    const ship = await (pirate as any).createShip({ name: "s1" });
    await pirate.update({ ship_attributes: { name: "s2", id: ship.id } });
    expect((await Ship.find(ship.id)).name).toBe("s1");
    resetShipConfig();
  });

  it("reuse already built new record", async () => {
    Pirate.acceptsNestedAttributesFor("ship");
    const pirate = new Pirate();
    const shipBuiltFirst = (pirate.association("ship") as any).build();
    await (pirate as any).setShipAttributes({ name: "Ship 1" });
    expect((pirate.association("ship") as any).target).toBe(shipBuiltFirst);
    resetShipConfig();
  });

  it("do not allow assigning foreign key when reusing existing new record", async () => {
    Pirate.acceptsNestedAttributesFor("ship");
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate.association("ship") as any).build();
    await (pirate as any).setShipAttributes({ name: "Ship 1", pirate_id: Number(pirate.id) + 1 });
    expect(Number((pirate.association("ship") as any).target.pirate_id)).toBe(Number(pirate.id));
    resetShipConfig();
  });

  it("reject if with a proc which returns true always for has many", async () => {
    Human.acceptsNestedAttributesFor("interests", { rejectIf: () => true });
    const human = await Human.create({ name: "John" });
    const interest = await (human as any).interests.create({ topic: "photography" });
    await human.update({ interests_attributes: { topic: "gardening", id: interest.id } });
    expect((await Interest.find(interest.id)).topic).toBe("photography");
  });

  it("destroy works independent of reject if", async () => {
    Human.acceptsNestedAttributesFor("interests", { rejectIf: () => true, allowDestroy: true });
    const human = await Human.create({ name: "Jon" });
    const interest = await (human as any).interests.create({ topic: "the ladies" });
    await human.update({ interests_attributes: { _destroy: "1", id: interest.id } });
    await human.reload();
    assertEmpty(await (human as any).interests.toArray());
  });

  it("reject if is not short circuited if allow destroy is false", async () => {
    Pirate.acceptsNestedAttributesFor("ship", {
      rejectIf: (a) => hashAref(a, "name") === "The Golden Hind",
      allowDestroy: false,
    });
    const pirate = await Pirate.createBang({
      catchphrase: "Stop wastin' me time",
      ship_attributes: { name: "White Pearl", _destroy: "1" },
    });
    expect((await shipOf(await Pirate.find(pirate.id)))!.name).toBe("White Pearl");

    let p = await Pirate.find(pirate.id);
    await p.updateBang({
      ship_attributes: { id: (await shipOf(p))!.id, name: "The Golden Hind", _destroy: "1" },
    });
    expect((await shipOf(await Pirate.find(pirate.id)))!.name).toBe("White Pearl");

    p = await Pirate.find(pirate.id);
    await p.updateBang({
      ship_attributes: { id: (await shipOf(p))!.id, name: "Black Pearl", _destroy: "1" },
    });
    expect((await shipOf(await Pirate.find(pirate.id)))!.name).toBe("Black Pearl");
    resetShipConfig();
  });

  it("has many association updating a single record", async () => {
    Human.acceptsNestedAttributesFor("interests");
    const human = await Human.create({ name: "John" });
    const interest = await (human as any).interests.create({ topic: "photography" });
    await human.update({ interests_attributes: { topic: "gardening", id: interest.id } });
    expect((await Interest.find(interest.id)).topic).toBe("gardening");
  });

  it("reject if with blank nested attributes id", async () => {
    Pirate.acceptsNestedAttributesFor("ship", {
      rejectIf: (a) => hashAref(a, "id") == null || hashAref(a, "id") === "",
    });
    const pirate = new Pirate({ catchphrase: "Stop wastin' me time" });
    await (pirate as any).setShipAttributes({ id: "" });
    await assertNothingRaised(() => pirate.saveBang());
    resetShipConfig();
  });

  it("first and array index zero methods return the same value when nested attributes are set to update existing record", async () => {
    Human.acceptsNestedAttributesFor("interests");
    const created = await Human.create({ name: "John" });
    const interest = await (created as any).interests.create({ topic: "gardening" });
    const human = await Human.find(created.id);
    await (human as any).setInterestsAttributes([{ id: interest.id, topic: "gardening" }]);
    const first = await (human as any).interests.first();
    const arr = await (human as any).interests.toArray();
    expect(first.topic).toBe(arr[0].topic);
  });

  it("should not create duplicates with create with", async () => {
    Human.acceptsNestedAttributesFor("interests");
    await assertDifference(
      () => Interest.count(),
      1,
      null,
      async () => {
        await Human.createWith({
          interests_attributes: [{ topic: "Pirate king" }],
        }).findOrCreateByBang({ name: "Monkey D. Luffy" });
      },
    );
  });

  it("updating models with cpk provided as strings", async () => {
    const book = await CpkBook.createBang({ id: [1, 2], shop_id: 3 });
    await (book as any).chapters.createBang({ id: [1, 3], title: "Title" });
    await assertQueriesCount(4, async () => {
      await book.updateBang({ chapters_attributes: { id: ["1", "3"], title: "New title" } });
    });
    await book.reload();
    expect(Number(await (book as any).chapters.count())).toBe(1);
    expect((await (book as any).chapters.first()).title).toBe("New title");
  });
});

describe("TestNestedAttributesOnAHasOneAssociation", () => {
  coreFixtures();
  beforeAll(() => Treasure.acceptsNestedAttributesFor("looter"));

  async function setup(): Promise<{ pirate: Pirate; ship: Ship }> {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    const ship = await (pirate as any).createShip({ name: "Nights Dirty Lightning" });
    return { pirate, ship };
  }

  it("should raise argument error if trying to build polymorphic belongs to", async () => {
    const exception = await assertRaise([ArgumentError], {}, () => {
      new Treasure({ name: "pearl", looter_attributes: { catchphrase: "Arrr" } });
    });
    expect(exception.message).toBe(
      "Cannot build association `looter'. Are you trying to build a polymorphic one-to-one association?",
    );
  });

  it("should define an attribute writer method for the association", async () => {
    const { pirate } = await setup();
    assertRespondTo(pirate, "setShipAttributes");
  });

  it("should build a new record if there is no id", async () => {
    const { pirate, ship } = await setup();
    await ship.destroy();
    const p = await Pirate.find(pirate.id);
    await (p as any).setShipAttributes({ name: "Davy Jones Gold Dagger" });
    const target = (p.association("ship") as any).target as Ship;
    expect(target.isPersisted()).toBeFalsy();
    expect(target.name).toBe("Davy Jones Gold Dagger");
  });

  it("should not build a new record if there is no id and destroy is truthy", async () => {
    const { pirate, ship } = await setup();
    await ship.destroy();
    const p = await Pirate.find(pirate.id);
    await (p as any).setShipAttributes({ name: "Davy Jones Gold Dagger", _destroy: "1" });
    expect((p.association("ship") as any).target).toBeNull();
  });

  it("should not build a new record if a reject if proc returns false", async () => {
    const { pirate, ship } = await setup();
    await ship.destroy();
    const p = await Pirate.find(pirate.id);
    await (p as any).setShipAttributes({});
    expect((p.association("ship") as any).target).toBeNull();
  });

  it("should replace an existing record if there is no id", async () => {
    const { pirate, ship } = await setup();
    const p = await Pirate.find(pirate.id);
    await shipOf(p);
    await (p as any).setShipAttributes({ name: "Davy Jones Gold Dagger" });
    const target = (p.association("ship") as any).target as Ship;
    expect(target.isPersisted()).toBeFalsy();
    expect(target.name).toBe("Davy Jones Gold Dagger");
    expect(ship.name).toBe("Nights Dirty Lightning");
  });

  it("should not replace an existing record if there is no id and destroy is truthy", async () => {
    const { pirate, ship } = await setup();
    const p = await Pirate.find(pirate.id);
    await shipOf(p);
    await (p as any).setShipAttributes({ name: "Davy Jones Gold Dagger", _destroy: "1" });
    const target = (p.association("ship") as any).target as Ship;
    expect(String(target.id)).toBe(String(ship.id));
    expect(target.name).toBe("Nights Dirty Lightning");
  });

  it("should modify an existing record if there is a matching id", async () => {
    const { pirate, ship } = await setup();
    const p = await Pirate.find(pirate.id);
    await shipOf(p);
    await (p as any).setShipAttributes({ id: ship.id, name: "Davy Jones Gold Dagger" });
    const target = (p.association("ship") as any).target as Ship;
    expect(String(target.id)).toBe(String(ship.id));
    expect(target.name).toBe("Davy Jones Gold Dagger");
  });

  it("should raise RecordNotFound if an id is given but doesnt return a record", async () => {
    const { pirate } = await setup();
    const exception = await assertRaise([RecordNotFound], {}, async () => {
      await (pirate as any).setShipAttributes({ id: 1234567890 });
      await pirate.save();
    });
    expect(exception.message).toBe(
      `Couldn't find Ship with ID=1234567890 for Pirate with ID=${pirate.id}`,
    );
  });

  it("should take a hash with string keys and update the associated model", async () => {
    const { pirate, ship } = await setup();
    const p = await Pirate.find(pirate.id);
    await shipOf(p);
    await (p as any).setShipAttributes({ id: String(ship.id), name: "Davy Jones Gold Dagger" });
    const target = (p.association("ship") as any).target as Ship;
    expect(String(target.id)).toBe(String(ship.id));
    expect(target.name).toBe("Davy Jones Gold Dagger");
  });

  it("should modify an existing record if there is a matching composite id", async () => {
    const { pirate, ship } = await setup();
    vi.spyOn(ship, "id", "get").mockReturnValue("ABC1X");
    await (pirate as any).setShipAttributes({ id: ship.id, name: "Davy Jones Gold Dagger" });
    expect((pirate.association("ship") as any).target.name).toBe("Davy Jones Gold Dagger");
  });

  it("should destroy an existing record if there is a matching id and destroy is truthy", async () => {
    const { pirate, ship } = await setup();
    await ship.destroy();
    for (const truth of [1, "1", true, "true"]) {
      const p = await Pirate.find(pirate.id);
      const s = await (p as any).createShip({ name: "Mister Pablo" });
      await p.update({ ship_attributes: { id: s.id, _destroy: truth } });
      expect(await shipOf(await Pirate.find(pirate.id))).toBeNull();
      await expect(Ship.find(s.id)).rejects.toThrow(RecordNotFound);
    }
  });

  it("should not destroy an existing record if destroy is not truthy", async () => {
    const { pirate, ship } = await setup();
    for (const notTruth of [null, "0", 0, "false", false]) {
      const p = await Pirate.find(pirate.id);
      await shipOf(p);
      await p.update({ ship_attributes: { id: ship.id, _destroy: notTruth } });
      expect(String((await Ship.find(ship.id)).id)).toBe(String(ship.id));
    }
  });

  it("should not destroy an existing record if allow destroy is false", async () => {
    const { pirate, ship } = await setup();
    Pirate.acceptsNestedAttributesFor("ship", {
      allowDestroy: false,
      rejectIf: isEmpty,
    });
    await pirate.update({ ship_attributes: { id: ship.id, _destroy: "1" } });
    const reloaded = await shipOf(await Pirate.find(pirate.id));
    expect(String(reloaded!.id)).toBe(String(ship.id));
    Pirate.acceptsNestedAttributesFor("ship", {
      allowDestroy: true,
      rejectIf: isEmpty,
    });
  });

  it("should also work with a HashWithIndifferentAccess", async () => {
    const { pirate, ship } = await setup();
    await (pirate as any).setShipAttributes({ id: ship.id, name: "Davy Jones Gold Dagger" });
    const target = (pirate.association("ship") as any).target as Ship;
    expect(target.isPersisted()).toBeTruthy();
    expect(target.name).toBe("Davy Jones Gold Dagger");
  });

  it("should work with update as well", async () => {
    const { pirate, ship } = await setup();
    await pirate.update({
      catchphrase: "Arr",
      ship_attributes: { id: ship.id, name: "Mister Pablo" },
    });
    const p = await Pirate.find(pirate.id);
    expect((p as any).catchphrase).toBe("Arr");
    expect((await shipOf(p))!.name).toBe("Mister Pablo");
  });

  it("should defer updating nested associations until after base attributes are set", async () => {
    const { ship } = await setup();
    const part = new ShipPart();
    (part as any).attributes = { ship_attributes: { name: "Prometheus" }, ship_id: ship.id };
    expect((await (part.association("ship") as any).loadTarget()).name).toBe("Prometheus");
  });

  it("should not destroy the associated model until the parent is saved", async () => {
    const { pirate, ship } = await setup();
    (pirate as any).attributes = { ship_attributes: { id: ship.id, _destroy: "1" } };
    const target = (pirate.association("ship") as any).target as Ship;
    expect(target.isDestroyed()).toBeFalsy();
    expect(target.markedForDestruction()).toBeTruthy();
    await pirate.save();
    expect(target.isDestroyed()).toBeTruthy();
    expect(await shipOf(await Pirate.find(pirate.id))).toBeNull();
  });

  it("should automatically enable autosave on the association", () => {
    expect(Pirate.reflectOnAssociation("ship")?.options.autosave).toBeTruthy();
  });

  it("should accept update only option", async () => {
    const { pirate, ship } = await setup();
    await pirate.update({ updateOnlyShip_attributes: { id: ship.id, name: "Mayflower" } });
    expect((await shipOf(await Pirate.find(pirate.id)))!.name).toBe("Mayflower");
  });

  it("should create new model when nothing is there and update only is true", async () => {
    const { pirate, ship } = await setup();
    await (ship as any).delete();
    const p = await Pirate.find(pirate.id);
    await p.update({ updateOnlyShip_attributes: { name: "Mayflower" } });
    expect(await shipOf(await Pirate.find(pirate.id))).not.toBeNull();
  });

  it("should update existing when update only is true and no id is given", async () => {
    const { pirate, ship } = await setup();
    await (ship as any).delete();
    const newShip = await (pirate as any).createUpdateOnlyShip({ name: "Nights Dirty Lightning" });
    await pirate.update({ updateOnlyShip_attributes: { name: "Mayflower" } });
    expect((await newShip.reload()).name).toBe("Mayflower");
    expect((await shipOf(await pirate.reload()))!.id).toEqual(newShip.id);
  });

  it("should update existing when update only is true and id is given", async () => {
    const { pirate, ship } = await setup();
    await (ship as any).delete();
    const newShip = await (pirate as any).createUpdateOnlyShip({ name: "Nights Dirty Lightning" });
    await pirate.update({ updateOnlyShip_attributes: { name: "Mayflower", id: newShip.id } });
    expect((await newShip.reload()).name).toBe("Mayflower");
    expect((await shipOf(await pirate.reload()))!.id).toEqual(newShip.id);
  });

  it("should destroy existing when update only is true and id is given and is marked for destruction", async () => {
    Pirate.acceptsNestedAttributesFor("updateOnlyShip", { updateOnly: true, allowDestroy: true });
    const { pirate, ship } = await setup();
    await (ship as any).delete();
    const newShip = await (pirate as any).createUpdateOnlyShip({ name: "Nights Dirty Lightning" });
    await pirate.update({
      updateOnlyShip_attributes: { name: "Mayflower", id: newShip.id, _destroy: true },
    });
    expect(await shipOf(await Pirate.find(pirate.id))).toBeNull();
    await expect(Ship.find(newShip.id)).rejects.toThrow(RecordNotFound);
    Pirate.acceptsNestedAttributesFor("updateOnlyShip", { updateOnly: true, allowDestroy: false });
  });

  it("should raise an argument error if something other than a hash is passed in", async () => {
    const { pirate } = await setup();
    const exception = await assertRaise([ArgumentError], {}, () =>
      pirate.update({ ship_attributes: "foo" } as any),
    );
    expect(exception.message).toBe("Hash expected for `ship` attributes, got String");
  });
});

describe("TestNestedAttributesOnABelongsToAssociation", () => {
  coreFixtures();

  async function setup(): Promise<{ ship: Ship; pirate: Pirate }> {
    const ship = new Ship({ name: "Nights Dirty Lightning" });
    const pirate = (ship.association("pirate") as any).build({ catchphrase: "Aye" });
    await ship.saveBang();
    return { ship, pirate };
  }

  it("should define an attribute writer method for the association", async () => {
    const { ship } = await setup();
    assertRespondTo(ship, "setPirateAttributes");
  });

  it("should build a new record if there is no id", async () => {
    const { ship, pirate } = await setup();
    await pirate.destroy();
    const s = await Ship.find(ship.id);
    await (s as any).setPirateAttributes({ catchphrase: "Arr" });
    const target = (s.association("pirate") as any).target as Pirate;
    expect(target.isPersisted()).toBeFalsy();
    expect((target as any).catchphrase).toBe("Arr");
  });

  it("should not build a new record if there is no id and destroy is truthy", async () => {
    const { ship, pirate } = await setup();
    await pirate.destroy();
    const s = await Ship.find(ship.id);
    await (s as any).setPirateAttributes({ catchphrase: "Arr", _destroy: "1" });
    expect((s.association("pirate") as any).target).toBeNull();
  });

  it("should not build a new record if a reject if proc returns false", async () => {
    const { ship, pirate } = await setup();
    await pirate.destroy();
    const s = await Ship.find(ship.id);
    await (s as any).setPirateAttributes({});
    expect((s.association("pirate") as any).target).toBeNull();
  });

  it("should replace an existing record if there is no id", async () => {
    const { ship, pirate } = await setup();
    const s = await Ship.find(ship.id);
    await pirateOf(s);
    await (s as any).setPirateAttributes({ catchphrase: "Arr" });
    const target = (s.association("pirate") as any).target as Pirate;
    expect(target.isPersisted()).toBeFalsy();
    expect((target as any).catchphrase).toBe("Arr");
    expect((pirate as any).catchphrase).toBe("Aye");
  });

  it("should not replace an existing record if there is no id and destroy is truthy", async () => {
    const { ship, pirate } = await setup();
    const s = await Ship.find(ship.id);
    await pirateOf(s);
    await (s as any).setPirateAttributes({ catchphrase: "Arr", _destroy: "1" });
    const target = (s.association("pirate") as any).target as Pirate;
    expect(String(target.id)).toBe(String(pirate.id));
    expect((target as any).catchphrase).toBe("Aye");
  });

  it("should modify an existing record if there is a matching id", async () => {
    const { ship, pirate } = await setup();
    const s = await Ship.find(ship.id);
    await pirateOf(s);
    await (s as any).setPirateAttributes({ id: pirate.id, catchphrase: "Arr" });
    const target = (s.association("pirate") as any).target as Pirate;
    expect(String(target.id)).toBe(String(pirate.id));
    expect((target as any).catchphrase).toBe("Arr");
  });

  it("should raise RecordNotFound if an id is given but doesnt return a record", async () => {
    const { ship } = await setup();
    const exception = await assertRaise([RecordNotFound], {}, async () => {
      await (ship as any).setPirateAttributes({ id: 1234567890 });
      await ship.save();
    });
    expect(exception.message).toBe(
      `Couldn't find Pirate with ID=1234567890 for Ship with ID=${ship.id}`,
    );
  });

  it("should take a hash with string keys and update the associated model", async () => {
    const { ship, pirate } = await setup();
    const s = await Ship.find(ship.id);
    await pirateOf(s);
    await (s as any).setPirateAttributes({ id: String(pirate.id), catchphrase: "Arr" });
    const target = (s.association("pirate") as any).target as Pirate;
    expect(String(target.id)).toBe(String(pirate.id));
    expect((target as any).catchphrase).toBe("Arr");
  });

  it("should modify an existing record if there is a matching composite id", async () => {
    const { ship, pirate } = await setup();
    vi.spyOn(pirate, "id", "get").mockReturnValue("ABC1X");
    await (ship as any).setPirateAttributes({ id: pirate.id, catchphrase: "Arr" });
    expect((ship.association("pirate") as any).target.catchphrase).toBe("Arr");
  });

  it("should destroy an existing record if there is a matching id and destroy is truthy", async () => {
    const { ship, pirate } = await setup();
    await pirate.destroy();
    for (const truth of [1, "1", true, "true"]) {
      const s = await Ship.find(ship.id);
      const p = await (s as any).createPirate({ catchphrase: "Arr" });
      await s.update({ pirate_attributes: { id: p.id, _destroy: truth } });
      await expect(Pirate.find(p.id)).rejects.toThrow(RecordNotFound);
    }
  });

  it("should unset association when an existing record is destroyed", async () => {
    const { ship, pirate } = await setup();
    const originalId = pirate.id;
    await ship.updateBang({ pirate_attributes: { id: pirate.id, _destroy: true } });
    assertEmpty(await Pirate.where({ id: originalId }));
    expect((ship as any).pirate_id).toBeNull();
    expect(await pirateOf(ship)).toBeNull();

    await ship.reload();
    assertEmpty(await Pirate.where({ id: originalId }));
    expect((ship as any).pirate_id).toBeNull();
    expect(await pirateOf(ship)).toBeNull();
  });

  it("should not destroy an existing record if destroy is not truthy", async () => {
    const { ship, pirate } = await setup();
    for (const notTruth of [null, "0", 0, "false", false]) {
      await ship.update({ pirate_attributes: { id: pirate.id, _destroy: notTruth } });
      await assertNothingRaised(async () => (await pirateOf(ship))!.reload());
    }
  });

  it("should not destroy an existing record if allow destroy is false", async () => {
    const { ship, pirate } = await setup();
    Ship.acceptsNestedAttributesFor("pirate", {
      allowDestroy: false,
      rejectIf: isEmpty,
    });
    await ship.update({ pirate_attributes: { id: pirate.id, _destroy: "1" } });
    await assertNothingRaised(async () => (await pirateOf(ship))!.reload());
    Ship.acceptsNestedAttributesFor("pirate", {
      allowDestroy: true,
      rejectIf: isEmpty,
    });
  });

  it("should work with update as well", async () => {
    const { ship, pirate } = await setup();
    await ship.update({
      name: "Mister Pablo",
      pirate_attributes: { id: pirate.id, catchphrase: "Arr" },
    });
    const s = await Ship.find(ship.id);
    expect(s.name).toBe("Mister Pablo");
    expect(((await pirateOf(s)) as any).catchphrase).toBe("Arr");
  });

  it("should not destroy the associated model until the parent is saved", async () => {
    const { ship, pirate } = await setup();
    (ship as any).attributes = { pirate_attributes: { id: pirate.id, _destroy: true } };
    await assertNothingRaised(() => Pirate.find(pirate.id));
    await ship.save();
    await expect(Pirate.find(pirate.id)).rejects.toThrow(RecordNotFound);
  });

  it("should automatically enable autosave on the association", () => {
    expect(Ship.reflectOnAssociation("pirate")?.options.autosave).toBeTruthy();
  });

  it("should create new model when nothing is there and update only is true", async () => {
    const { ship, pirate } = await setup();
    await (pirate as any).delete();
    const s = await Ship.find(ship.id);
    ((await s.reload()) as any).attributes = {
      updateOnlyPirate_attributes: { catchphrase: "Arr" },
    };
    expect(
      ((await s.association("updateOnlyPirate").loadTarget()) as Pirate).isPersisted(),
    ).toBeFalsy();
  });

  it("should update existing when update only is true and no id is given", async () => {
    const { ship, pirate } = await setup();
    await (pirate as any).delete();
    const newPirate = await (ship as any).createUpdateOnlyPirate({ catchphrase: "Aye" });
    await ship.update({ updateOnlyPirate_attributes: { catchphrase: "Arr" } });
    expect((await newPirate.reload()).catchphrase).toBe("Arr");
    await ship.reload();
    expect(((await ship.association("updateOnlyPirate").loadTarget()) as Pirate).id).toEqual(
      newPirate.id,
    );
  });

  it("should update existing when update only is true and id is given", async () => {
    const { ship, pirate } = await setup();
    await (pirate as any).delete();
    const newPirate = await (ship as any).createUpdateOnlyPirate({ catchphrase: "Aye" });
    await ship.update({ updateOnlyPirate_attributes: { catchphrase: "Arr", id: newPirate.id } });
    expect((await newPirate.reload()).catchphrase).toBe("Arr");
    await ship.reload();
    expect(((await ship.association("updateOnlyPirate").loadTarget()) as Pirate).id).toEqual(
      newPirate.id,
    );
  });

  it("should destroy existing when update only is true and id is given and is marked for destruction", async () => {
    Ship.acceptsNestedAttributesFor("updateOnlyPirate", { updateOnly: true, allowDestroy: true });
    const { ship, pirate } = await setup();
    await (pirate as any).delete();
    const newPirate = await (ship as any).createUpdateOnlyPirate({ catchphrase: "Aye" });
    await ship.update({
      updateOnlyPirate_attributes: { catchphrase: "Arr", id: newPirate.id, _destroy: true },
    });
    await expect(Pirate.find(newPirate.id)).rejects.toThrow(RecordNotFound);
    Ship.acceptsNestedAttributesFor("updateOnlyPirate", { updateOnly: true, allowDestroy: false });
  });

  it("should raise an argument error if something other than a hash is passed in", async () => {
    const { ship } = await setup();
    const exception = await assertRaise([ArgumentError], {}, () =>
      ship.update({ pirate_attributes: "foo" } as any),
    );
    expect(exception.message).toBe("Hash expected for `pirate` attributes, got String");
  });
});

function collectionAssociationTests(
  associationName: "birds" | "parrots",
  childClass: typeof Bird | typeof Parrot,
  buildSetup: () => Promise<{ pirate: Pirate; child1: any; child2: any }>,
): void {
  const setter = `${associationName}_attributes`;
  const write = (p: Pirate, value: unknown): Promise<void> | void =>
    (p as any)[`set${associationName[0].toUpperCase()}${associationName.slice(1)}Attributes`](
      value,
    );
  const proxy = (p: Pirate) => (p as any)[associationName];
  const childName = childClass === Bird ? "Bird" : "Parrot";

  async function alternateParams(child1: any, child2: any): Promise<Record<string, any>> {
    return {
      foo: { id: child1.id, name: "Grace OMalley" },
      bar: { id: child2.id, name: "Privateers Greed" },
    };
  }

  it("should define an attribute writer method for the association", async () => {
    const { pirate } = await buildSetup();
    assertRespondTo(
      pirate,
      `set${associationName[0].toUpperCase()}${associationName.slice(1)}Attributes`,
    );
  });

  it("should raise an UnknownAttributeError for non existing nested attributes for has many", async () => {
    const { pirate } = await buildSetup();
    const exception = await assertRaise([UnknownAttributeError], {}, async () => {
      await write(pirate, [{ peg_leg: true }]);
      await pirate.save();
    });
    expect(exception.message).toMatch(`unknown attribute 'peg_leg' for ${childName}.`);
  });

  it("should save only one association on create", async () => {
    const pirate = (await Pirate.createBang({
      catchphrase: "Arr",
      [setter]: { foo: { name: "Grace OMalley" } },
    } as any)) as unknown as Pirate;
    const reloaded = await Pirate.find(pirate.id);
    expect(Number(await proxy(reloaded).count())).toBe(1);
  });

  it("should take a hash with string keys and assign the attributes to the associated models", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    await pirate.update({ [setter]: await alternateParams(child1, child2) });
    expect([
      (await childClass.find(child1.id)).name,
      (await childClass.find(child2.id)).name,
    ]).toEqual(["Grace OMalley", "Privateers Greed"]);
  });

  it("should take an array and assign the attributes to the associated models", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    await write(pirate, Object.values(await alternateParams(child1, child2)));
    await pirate.save();
    expect([
      (await childClass.find(child1.id)).name,
      (await childClass.find(child2.id)).name,
    ]).toEqual(["Grace OMalley", "Privateers Greed"]);
  });

  it("should also work with a HashWithIndifferentAccess", async () => {
    const { pirate, child1 } = await buildSetup();
    await write(pirate, { foo: { id: child1.id, name: "Grace OMalley" } });
    await pirate.save();
    expect((await childClass.find(child1.id)).name).toBe("Grace OMalley");
  });

  it("should take a hash and assign the attributes to the associated models", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    (pirate as any).attributes = { [setter]: await alternateParams(child1, child2) };
    const target = await proxy(pirate).loadTarget();
    expect(target[0].name).toBe("Grace OMalley");
    expect(target[target.length - 1].name).toBe("Privateers Greed");
  });

  it("should not load association when updating existing records", async () => {
    const { pirate, child1 } = await buildSetup();
    await pirate.reload();
    await write(pirate, [{ id: child1.id, name: "Grace OMalley" }]);
    expect(proxy(pirate).loaded).toBeFalsy();
    await pirate.save();
    expect(proxy(pirate).loaded).toBeFalsy();
    expect((await childClass.find(child1.id)).name).toBe("Grace OMalley");
  });

  it("should not overwrite unsaved updates when loading association", async () => {
    const { pirate, child1 } = await buildSetup();
    await pirate.reload();
    await write(pirate, [{ id: child1.id, name: "Grace OMalley" }]);
    const target = await proxy(pirate).loadTarget();
    expect(target.find((r: any) => String(r.id) === String(child1.id)).name).toBe("Grace OMalley");
  });

  it("should preserve order when not overwriting unsaved updates", async () => {
    const { pirate, child1 } = await buildSetup();
    await pirate.reload();
    await write(pirate, [{ id: child1.id, name: "Grace OMalley" }]);
    const target = await proxy(pirate).loadTarget();
    expect(String(target[0].id)).toBe(String(child1.id));
  });

  it("should refresh saved records when not overwriting unsaved updates", async () => {
    const { pirate } = await buildSetup();
    await pirate.reload();
    const record = new (childClass as any)({ name: "Grace OMalley" });
    await proxy(pirate).push(record);
    await record.saveBang();
    const last = (await proxy(pirate).loadTarget()).at(-1);
    await last.updateBang({ name: "Polly" });
    expect((await proxy(pirate).loadTarget()).at(-1).name).toBe("Polly");
  });

  it("should not remove scheduled destroys when loading association", async () => {
    const { pirate, child1 } = await buildSetup();
    await pirate.reload();
    await write(pirate, [{ id: child1.id, _destroy: "1" }]);
    const target = await proxy(pirate).loadTarget();
    expect(
      target.find((r: any) => String(r.id) === String(child1.id)).markedForDestruction(),
    ).toBeTruthy();
  });

  it("should take a hash with composite id keys and assign the attributes to the associated models", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    vi.spyOn(child1, "id", "get").mockReturnValue("ABC1X" as any);
    vi.spyOn(child2, "id", "get").mockReturnValue("ABC2X" as any);
    await (pirate as any).setAttributes({
      [setter]: [
        { id: child1.id, name: "Grace OMalley" },
        { id: child2.id, name: "Privateers Greed" },
      ],
    });
    expect([child1.name, child2.name]).toEqual(["Grace OMalley", "Privateers Greed"]);
  });

  it("should raise RecordNotFound if an id is given but doesnt return a record", async () => {
    const { pirate } = await buildSetup();
    await proxy(pirate).load();
    const exception = await assertRaise([RecordNotFound], {}, () =>
      write(pirate, [{ id: 1234567890 }]),
    );
    expect(exception.message).toBe(
      `Couldn't find ${childName} with ID=1234567890 for Pirate with ID=${pirate.id}`,
    );
  });

  it("should raise RecordNotFound if an id belonging to a different record is given", async () => {
    const { pirate } = await buildSetup();
    const otherPirate = await Pirate.createBang({ catchphrase: "Ahoy!" });
    const otherChild = await proxy(otherPirate).createBang({ name: "Buccaneers Servant" });
    await proxy(pirate).load();
    const exception = await assertRaise([RecordNotFound], {}, () =>
      write(pirate, [{ id: otherChild.id }]),
    );
    expect(exception.message).toBe(
      `Couldn't find ${childName} with ID=${otherChild.id} for Pirate with ID=${pirate.id}`,
    );
  });

  it("should automatically build new associated models for each entry in a hash where the id is missing", async () => {
    const { pirate } = await buildSetup();
    await proxy(pirate).destroyAll();
    await pirate.reload();
    await (pirate as any).setAttributes({
      [setter]: { foo: { name: "Grace OMalley" }, bar: { name: "Privateers Greed" } },
    });
    const target = await proxy(pirate).loadTarget();
    expect(target[0].isPersisted()).toBeFalsy();
    expect(target[0].name).toBe("Grace OMalley");
    expect(target.at(-1).isPersisted()).toBeFalsy();
    expect(target.at(-1).name).toBe("Privateers Greed");
  });

  it("should not assign destroy key to a record", async () => {
    const { pirate } = await buildSetup();
    await assertNothingRaised(() => write(pirate, { foo: { _destroy: "0" } }));
  });

  it("should ignore new associated records with truthy destroy attribute", async () => {
    const { pirate } = await buildSetup();
    await proxy(pirate).destroyAll();
    await pirate.reload();
    await (pirate as any).setAttributes({
      [setter]: {
        foo: { name: "Grace OMalley" },
        bar: { name: "Privateers Greed", _destroy: "1" },
      },
    });
    const target = await proxy(pirate).loadTarget();
    expect(target.length).toBe(1);
    expect(target[0].name).toBe("Grace OMalley");
  });

  it("should ignore new associated records if a reject if proc returns false", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    const params = await alternateParams(child1, child2);
    params["baz"] = {};
    await assertNoDifference(
      () => proxy(pirate).count() as Promise<number>,
      null,
      () => {
        (pirate as any).attributes = { [setter]: params };
      },
    );
  });

  it("should sort the hash by the keys before building new associated models", async () => {
    const { pirate } = await buildSetup();
    const attributes: Record<string, any> = {};
    attributes["123726353"] = { name: "Grace OMalley" };
    attributes["2"] = { name: "Privateers Greed" };
    await write(pirate, attributes);
    const target = await proxy(pirate).loadTarget();
    expect(new Set(target.map((r: any) => r.name))).toEqual(
      new Set(["Posideons Killer", "Killer bandita Dionne", "Privateers Greed", "Grace OMalley"]),
    );
  });

  it("should raise an argument error if something else than a hash is passed", async () => {
    const { pirate } = await buildSetup();
    await assertNothingRaised(() => write(pirate, {}));
    await assertNothingRaised(() => write(pirate, {}));
    const exception = await assertRaise([ArgumentError], {}, () => write(pirate, "foo"));
    expect(exception.message).toBe(
      `Hash or Array expected for \`${associationName}\` attributes, got String`,
    );
  });

  it("should work with update as well", async () => {
    const { pirate, child1 } = await buildSetup();
    await pirate.update({
      catchphrase: "Arr",
      [setter]: { foo: { id: child1.id, name: "Grace OMalley" } },
    });
    expect((await childClass.find(child1.id)).name).toBe("Grace OMalley");
  });

  it("should update existing records and add new ones that have no id", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    const params = await alternateParams(child1, child2);
    params["baz"] = { name: "Buccaneers Servant" };
    await assertDifference(
      () => proxy(pirate).count() as Promise<number>,
      1,
      null,
      async () => {
        await pirate.update({ [setter]: params });
      },
    );
    const reloaded = await pirate.reload();
    expect(new Set((await proxy(reloaded).toArray()).map((r: any) => r.name))).toEqual(
      new Set(["Grace OMalley", "Privateers Greed", "Buccaneers Servant"]),
    );
  });

  it("should be possible to destroy a record", async () => {
    for (const trueVariable of ["1", 1, "true", true]) {
      const { pirate, child1, child2 } = await buildSetup();
      await pirate.reload();
      const record = await proxy(pirate).createBang({
        name: "Grace OMalley",
      });
      const params = await alternateParams(child1, child2);
      params["baz"] = { id: record.id, _destroy: trueVariable };
      await write(pirate, params);
      await assertDifference(
        () => proxy(pirate).count() as Promise<number>,
        -1,
        null,
        () => pirate.save(),
      );
    }
  });

  it("should not destroy the associated model with a non truthy argument", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    for (const falseVariable of [null, "", "0", 0, "false", false]) {
      const params = await alternateParams(child1, child2);
      params["foo"]["_destroy"] = falseVariable;
      await assertNoDifference(
        () => proxy(pirate).count() as Promise<number>,
        null,
        () => pirate.update({ [setter]: params } as any),
      );
    }
  });

  it("should not destroy the associated model until the parent is saved", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    const params = await alternateParams(child1, child2);
    params["baz"] = { id: child1.id, _destroy: true };
    await assertNoDifference(
      () => proxy(pirate).count() as Promise<number>,
      null,
      () => write(pirate, params),
    );
    await assertDifference(
      () => proxy(pirate).count() as Promise<number>,
      -1,
      null,
      () => pirate.save(),
    );
  });

  it("should automatically enable autosave on the association", () => {
    expect(Pirate.reflectOnAssociation(associationName)?.options.autosave).toBeTruthy();
  });

  it("can use symbols as object identifier", async () => {
    const { pirate } = await buildSetup();
    await (pirate as any).setAttributes({
      parrots_attributes: { foo: { name: "Lovely Day" }, bar: { name: "Blown Away" } },
    });
    await assertNothingRaised(() => pirate.saveBang());
  });

  it("assigning nested attributes target", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    const params = Object.values(await alternateParams(child1, child2));
    await write(pirate, params);
    await pirate.save();
    const nat = (
      pirate.association(associationName) as unknown as { nestedAttributesTarget: (Base | null)[] }
    ).nestedAttributesTarget;
    expect(nat.map((r) => (r ? String(r.id) : null))).toEqual([
      String(child1.id),
      String(child2.id),
    ]);
  });

  it("assigning nested attributes target with nil placeholder for rejected item", async () => {
    const { pirate, child1, child2 } = await buildSetup();
    const params = Object.values(await alternateParams(child1, child2));
    params.splice(1, 0, {});
    await write(pirate, params);
    await pirate.save();
    const nat = (
      pirate.association(associationName) as unknown as { nestedAttributesTarget: (Base | null)[] }
    ).nestedAttributesTarget;
    expect(nat.map((r) => (r ? String(r.id) : null))).toEqual([
      String(child1.id),
      null,
      String(child2.id),
    ]);
  });
}

describe("TestNestedAttributesOnAHasManyAssociation", () => {
  coreFixtures();

  collectionAssociationTests("birds", Bird, async () => {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).birds.createBang({ name: "Posideons Killer" });
    await (pirate as any).birds.createBang({ name: "Killer bandita Dionne" });
    const [child1, child2] = await (pirate as any).birds.toArray();
    return { pirate, child1, child2 };
  });

  it("validate presence of parent works with inverse of", async () => {
    expect(Human.reflectOnAssociation("interests")?.options.inverseOf).toBe("human");
    expect(Interest.reflectOnAssociation("human")?.options.inverseOf).toBe("interests");
    await repairValidations(Interest, async () => {
      (Interest as any).validates("human", { presence: true });
      await assertDifference(
        () => Human.count(),
        1,
        null,
        async () => {
          await assertDifference(
            () => Interest.count(),
            2,
            null,
            async () => {
              const human = await Human.createBang({
                name: "John",
                interests_attributes: [{ topic: "Cars" }, { topic: "Sports" }],
              });
              expect(Number(await (human as any).interests.count())).toBe(2);
            },
          );
        },
      );
    });
  });

  it("numeric column changes from zero to no empty string", async () => {
    Human.acceptsNestedAttributesFor("interests");
    await repairValidations(Interest, async () => {
      (Interest as any).validates("zine_id", { numericality: true });
      const human = await Human.create({ name: "John" });
      const interest = await (human as any).interests.create({ topic: "bar", zine_id: 0 });
      expect(await interest.save()).toBeTruthy();
      expect(
        await human.update({ interests_attributes: { id: interest.id, zine_id: "foo" } }),
      ).toBeFalsy();
    });
  });
});

describe("TestNestedAttributesOnAHasAndBelongsToManyAssociation", () => {
  coreFixtures();

  collectionAssociationTests("parrots", Parrot, async () => {
    const pirate = await Pirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).parrots.createBang({ name: "Posideons Killer" });
    await (pirate as any).parrots.createBang({ name: "Killer bandita Dionne" });
    const [child1, child2] = await (pirate as any).parrots.toArray();
    return { pirate, child1, child2 };
  });
});

function limitTests(makePirate: () => Promise<Pirate>): void {
  it("limit with less records", async () => {
    const pirate = await makePirate();
    await (pirate as any).setAttributes({ parrots_attributes: { foo: { name: "Big Big Love" } } });
    await assertDifference(
      () => Parrot.count(),
      1,
      null,
      () => pirate.saveBang(),
    );
  });

  it("limit with number exact records", async () => {
    const pirate = await makePirate();
    await (pirate as any).setAttributes({
      parrots_attributes: {
        foo: { name: "Lovely Day" },
        bar: { name: "Blown Away" },
      },
    });
    await assertDifference(
      () => Parrot.count(),
      2,
      null,
      () => pirate.saveBang(),
    );
  });

  it("limit with exceeding records", async () => {
    const pirate = await makePirate();
    expect(() =>
      (pirate as any).setAttributes({
        parrots_attributes: {
          foo: { name: "Lovely Day" },
          bar: { name: "Blown Away" },
          car: { name: "The Happening" },
        },
      }),
    ).toThrow(TooManyRecords);
  });

  it("limit does not count the attributes of a single record hash", async () => {
    const pirate = await makePirate();
    const parrot = await pirate.parrots.createBang({ name: "Polly" });

    await pirate.setAttributes({
      parrots_attributes: { id: parrot.id, name: "New Name", color: "green", breed: 1 },
    });
    expect(parrot.name).toBe("New Name");
  });
}

describe("TestNestedAttributesLimitNumeric", () => {
  coreFixtures();
  beforeAll(() => Pirate.acceptsNestedAttributesFor("parrots", { limit: 2 }));
  limitTests(
    async () =>
      await Pirate.createBang({
        catchphrase: "Don' botharrr talkin' like one, savvy?",
      }),
  );
});

describe("TestNestedAttributesLimitSymbol", () => {
  coreFixtures();
  beforeAll(() => Pirate.acceptsNestedAttributesFor("parrots", { limit: "parrotsLimit" }));
  limitTests(
    async () =>
      (await Pirate.createBang({
        catchphrase: "Don' botharrr talkin' like one, savvy?",
        parrotsLimit: 2,
      } as any)) as unknown as Pirate,
  );
});

describe("TestNestedAttributesLimitProc", () => {
  coreFixtures();
  beforeAll(() => Pirate.acceptsNestedAttributesFor("parrots", { limit: () => 2 }));
  limitTests(
    async () =>
      await Pirate.createBang({
        catchphrase: "Don' botharrr talkin' like one, savvy?",
      }),
  );
});

describe("TestNestedAttributesWithNonStandardPrimaryKeys", () => {
  const { owners, pets } = fixtures(["owners", "pets"]);

  beforeAll(() => {
    Owner.acceptsNestedAttributesFor("pets", { allowDestroy: true });
  });

  it("should update existing records with non standard primary key", async () => {
    const owner = owners("ashley");
    const pet1 = pets("chew");
    const pet2 = pets("mochi");
    await owner.update({
      pets_attributes: {
        "0": { id: pet1.id, name: "Foo" },
        "1": { id: pet2.id, name: "Bar" },
      },
    });
    expect((await (owner as any).pets.toArray()).map((p: any) => p.name)).toEqual(["Foo", "Bar"]);
  });

  it("attr accessor of child should be value provided during update", async () => {
    const owner = owners("ashley");
    const pet1 = pets("chew");
    await owner.update({
      pets_attributes: { "1": { id: pet1.id, name: "Foo2", current_user: "John", _destroy: true } },
    });
    expect(Pet.afterDestroyOutput).toBe("John");
  });
});

describe("TestHasOneAutosaveAssociationWhichItselfHasAutosaveAssociations", () => {
  coreFixtures();

  async function setup() {
    const pirate = await Pirate.createBang({ catchphrase: "My baby takes tha mornin' train!" });
    const ship = await (pirate as any).createShip({ name: "The good ship Dollypop" });
    const part = await ship.parts.createBang({ name: "Mast" });
    const trinket = await part.trinkets.createBang({ name: "Necklace" });
    return { pirate, ship, part, trinket };
  }

  it("when great-grandchild changed in memory, saving parent should save great-grandchild", async () => {
    const { pirate, trinket } = await setup();
    trinket.name = "changed";
    await pirate.save();
    expect((await Treasure.find(trinket.id)).name).toBe("changed");
  });

  it("when great-grandchild changed via attributes, saving parent should save great-grandchild", async () => {
    const { pirate, ship, part, trinket } = await setup();
    await (pirate as any).setAttributes({
      ship_attributes: {
        id: ship.id,
        parts_attributes: [
          { id: part.id, trinkets_attributes: [{ id: trinket.id, name: "changed" }] },
        ],
      },
    });
    await pirate.save();
    expect((await Treasure.find(trinket.id)).name).toBe("changed");
  });

  it("when great-grandchild marked_for_destruction via attributes, saving parent should destroy great-grandchild", async () => {
    const { pirate, ship, part, trinket } = await setup();
    await (pirate as any).setAttributes({
      ship_attributes: {
        id: ship.id,
        parts_attributes: [
          { id: part.id, trinkets_attributes: [{ id: trinket.id, _destroy: true }] },
        ],
      },
    });
    await assertDifference(
      () => part.trinkets.count() as Promise<number>,
      -1,
      null,
      () => pirate.save(),
    );
  });

  it("when great-grandchild added via attributes, saving parent should create great-grandchild", async () => {
    const { pirate, ship, part } = await setup();
    await (pirate as any).setAttributes({
      ship_attributes: {
        id: ship.id,
        parts_attributes: [{ id: part.id, trinkets_attributes: [{ name: "created" }] }],
      },
    });
    await assertDifference(
      () => part.trinkets.count() as Promise<number>,
      1,
      null,
      () => pirate.save(),
    );
  });

  it("when extra records exist for associations, validate (which calls nested_records_changed_for_autosave?) should not load them up", async () => {
    const { pirate, ship, trinket } = await setup();
    trinket.name = "changed";
    await Ship.createBang({ pirate_id: pirate.id, name: "The Black Rock" });
    await ShipPart.createBang({ ship_id: ship.id, name: "Stern" });
    await assertNoQueries(async () => {
      await pirate.isValid();
    });
  });
});

describe("TestHasManyAutosaveAssociationWhichItselfHasAutosaveAssociations", () => {
  coreFixtures();

  async function setup() {
    const ship = await Ship.createBang({ name: "The good ship Dollypop" });
    const part = await (ship as any).parts.createBang({ name: "Mast" });
    const trinket = await part.trinkets.createBang({ name: "Necklace" });
    return { ship, part, trinket };
  }

  it("if association is not loaded and association record is saved and then in memory record attributes should be saved", async () => {
    const { ship, part } = await setup();
    await (ship as any).setPartsAttributes([{ id: part.id, name: "Deck" }]);
    expect((ship.association("parts") as any).target.length).toBe(1);
    expect((await (ship as any).parts.toArray())[0].name).toBe("Deck");
  });

  it("if association is not loaded and child doesn't change and I am saving a grandchild then in memory record should be used", async () => {
    const { ship, part, trinket } = await setup();
    await (ship as any).setPartsAttributes([
      { id: part.id, trinkets_attributes: [{ id: trinket.id, name: "Ruby" }] },
    ]);
    expect((ship.association("parts") as any).target.length).toBe(1);
    const parts = await (ship as any).parts.toArray();
    expect(parts[0].name).toBe("Mast");
    await assertNoDifference(
      () => parts[0].association("trinkets").target.length as number,
      null,
      () => parts[0].association("trinkets").target.length,
    );
    expect((await parts[0].trinkets.toArray())[0].name).toBe("Ruby");
    await ship.save();
    expect((await (await (ship as any).parts.toArray())[0].trinkets.toArray())[0].name).toBe(
      "Ruby",
    );
  });

  it("when grandchild changed in memory, saving parent should save grandchild", async () => {
    const { ship, trinket } = await setup();
    trinket.name = "changed";
    await ship.save();
    expect((await Treasure.find(trinket.id)).name).toBe("changed");
  });

  it("when grandchild changed via attributes, saving parent should save grandchild", async () => {
    const { ship, part, trinket } = await setup();
    await (ship as any).setAttributes({
      parts_attributes: [
        { id: part.id, trinkets_attributes: [{ id: trinket.id, name: "changed" }] },
      ],
    });
    await ship.save();
    expect((await Treasure.find(trinket.id)).name).toBe("changed");
  });

  it("when grandchild marked_for_destruction via attributes, saving parent should destroy grandchild", async () => {
    const { ship, part, trinket } = await setup();
    await (ship as any).setAttributes({
      parts_attributes: [
        { id: part.id, trinkets_attributes: [{ id: trinket.id, _destroy: true }] },
      ],
    });
    await assertDifference(
      () => part.trinkets.count() as Promise<number>,
      -1,
      null,
      () => ship.save(),
    );
  });

  it("when grandchild added via attributes, saving parent should create grandchild", async () => {
    const { ship, part } = await setup();
    await (ship as any).setAttributes({
      parts_attributes: [{ id: part.id, trinkets_attributes: [{ name: "created" }] }],
    });
    await assertDifference(
      () => part.trinkets.count() as Promise<number>,
      1,
      null,
      () => ship.save(),
    );
  });

  it("circular references do not perform unnecessary queries", async () => {
    const ship = new Ship({ name: "The Black Rock" });
    const part = (ship.association("parts") as any).build({ name: "Stern" });
    (ship.association("treasures") as any).build({ looter: part });
    await assertQueriesCount(5, async () => {
      await ship.saveBang();
    });
  });

  it("nested singular associations are validated", async () => {
    const part = new ShipPart({ name: "Stern", ship_attributes: { name: null } });
    expect(await part.isValid()).toBeFalsy();
    expect((part as any).errors.fullMessages).toEqual(["Ship name can't be blank"]);
  });

  it("when extra records exist for associations, validate (which calls nested_records_changed_for_autosave?) should not load them up", async () => {
    const { ship, trinket } = await setup();
    trinket.name = "changed";
    await Ship.createBang({ name: "The Black Rock" });
    await ShipPart.createBang({ ship_id: ship.id, name: "Stern" });
    await assertNoQueries(async () => {
      await ship.isValid();
    });
  });
});

describe("TestIndexErrorsWithNestedAttributesOnlyMode", () => {
  fixtures({ guitars: [Guitar, {}], tuning_pegs: [TuningPeg, {}] });

  class IndexedGuitar extends Base {
    static tableName = "guitars";
    declare tuningPegs: AssociationProxy<TuningPeg>;
    static {
      this.hasMany("tuningPegs", {
        className: "TuningPeg",
        foreignKey: "guitar_id",
        indexErrors: "nestedAttributesOrder",
      });
      this.acceptsNestedAttributesFor("tuningPegs", {
        rejectIf: (a) => Number(hashAref(a, "pitch")) % 2 === 1,
      });
    }
  }

  it("index in nested_attributes_order order", async () => {
    const guitar = await IndexedGuitar.createBang({});
    await (guitar as any).tuningPegs.createBang({ pitch: 1 });
    const peg2 = await (guitar as any).tuningPegs.createBang({ pitch: 2 });
    expect(await guitar.isValid()).toBeTruthy();
    await guitar.update({ tuningPegs_attributes: [{ id: peg2.id, pitch: null }] });
    expect(await guitar.isValid()).toBeFalsy();
    expect([...(guitar as any).errors.messages.keys()]).toEqual([
      Symbol.for("tuning_pegs[0].pitch"),
    ]);
  });

  it("index unaffected by reject_if", async () => {
    const guitar = await IndexedGuitar.createBang({});
    await guitar.update({ tuningPegs_attributes: [{ pitch: 1 }, { pitch: null }] });
    expect(await guitar.isValid()).toBeFalsy();
    expect([...(guitar as any).errors.messages.keys()]).toEqual([
      Symbol.for("tuning_pegs[1].pitch"),
    ]);
  });
});

describe("TestNestedAttributesWithExtend", () => {
  fixtures({ pirates: [Pirate, {}], treasures: [Treasure, {}] });

  it("extend affects nested attributes", async () => {
    class SuperPirate extends Base {
      static tableName = "pirates";
      declare treasures: AssociationProxy<Treasure>;
      static {
        this.hasMany("treasures", {
          as: "looter",
          className: "Treasure",
          extend: Pirate.postTreasuresExtension,
        });
        this.acceptsNestedAttributesFor("treasures");
      }
    }
    constSet(TopLevel, "SuperPirate", SuperPirate);
    DescendantsTracker.registerSubclass(Base, SuperPirate);

    const pirate = await SuperPirate.createBang({
      catchphrase: "Don' botharrr talkin' like one, savvy?",
    });
    await (pirate as any).setTreasuresAttributes([{ id: null }]);
    const treasures = (await pirate.association("treasures").loadTarget()) as Treasure[];
    expect(treasures[0].name).toEqual("from extension");
  });
});

describe("TestNestedAttributesForDelegatedType", () => {
  fixtures({ entries: [Entry, {}], messages: [Message, {}] });
  beforeAll(() => {
    Entry.acceptsNestedAttributesFor("entryable");
  });

  it("should build a new record based on the delegated type", () => {
    const entry = new Entry({
      entryable_type: "Message",
      entryable_attributes: { subject: "Hello world!" },
    });
    const target = (entry.association("entryable") as any).target;
    expect(target.isPersisted()).toBeFalsy();
    expect(target.subject).toBe("Hello world!");
  });
});

describe("NestedAttributesForDeprecatedAssociationsTest", () => {
  fixtures(["cars"]);

  const model = DATSCar;
  let car: DATSCar;
  let tireAttributes: Record<string, unknown>;
  let bulbAttributes: Record<string, unknown>;

  beforeEach(async () => {
    car = (await model.first())!;
    tireAttributes = {};
    bulbAttributes = { name: "name for deprecated nested attributes" };
  });

  it("has_many", async () => {
    await assertNotDeprecatedAssociation("tires", { model }, () =>
      car.setTiresAttributes([tireAttributes]),
    );

    await assertDeprecatedAssociation(
      "deprecatedTires",
      { model, context: contextForMethod("deprecatedTires_attributes=") },
      () => car.setDeprecatedTiresAttributes([tireAttributes]),
    );

    const tire = (await car.deprecatedTires)[0];
    expect(
      Object.entries(tireAttributes).every(([k, v]) => rbEqual(tire.attributes[k], v)),
    ).toBeTruthy();
  });

  it("has_one", async () => {
    await assertNotDeprecatedAssociation("bulb", { model }, () =>
      car.setBulbAttributes(bulbAttributes),
    );

    await assertDeprecatedAssociation(
      "deprecatedBulb",
      { model, context: contextForMethod("deprecatedBulb_attributes=") },
      () => car.setDeprecatedBulbAttributes(bulbAttributes),
    );

    const bulb = await car.deprecatedBulb;
    expect(
      Object.entries(bulbAttributes).every(([k, v]) => rbEqual(bulb!.attributes[k], v)),
    ).toBeTruthy();
  });
});
