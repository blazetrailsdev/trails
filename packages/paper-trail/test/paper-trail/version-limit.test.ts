import { afterEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { hours } from "@blazetrails/activesupport";
import { Date as RubyDate } from "@blazetrails/date";
import { PaperTrail } from "@blazetrails/paper-trail";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { toYaml } from "@blazetrails/ruby-compat/yaml";
import { Animal, Dog, LimitedBicycle, Widget } from "../dummy-app/app/models.js";

describe("Cleaner", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  afterEach(() => {
    PaperTrail.config().versionLimit = null;
  });

  it("cleans up old versions with limit specified in model", async () => {
    PaperTrail.config().versionLimit = 10;

    const bike = await LimitedBicycle.create({ name: "Bike" });

    for (let i = 0; i < 15; i += 1) await bike.update({ name: `Name ${i}` });
    expect(await (await LimitedBicycle.find(bike.id)).versions.count()).toBe(4);
  });

  it("cleans up old versions with limit specified on base class", async () => {
    PaperTrail.config().versionLimit = 10;

    Animal.paperTrailOptions!.limit = 5;
    const { limit: _limit, ...withoutLimit } = Animal.paperTrailOptions!;
    Dog.paperTrailOptions = withoutLimit;

    const dog = await Dog.create({ name: "Fluffy" });

    for (let i = 0; i < 15; i += 1) await dog.update({ name: `Name ${i}` });
    expect(await (await Dog.find(dog.id)).versions.count()).toBe(6);
  });

  it("cleans up old versions", async () => {
    PaperTrail.config().versionLimit = 10;
    const widget = await Widget.create();

    for (let i = 0; i < 100; i += 1) {
      await widget.update({ name: `Name ${i}` });
      expect(await (await Widget.find(widget.id)).versions.count()).toBeLessThanOrEqual(11);
    }
  });

  it("deletes oldest versions, when the database returns them in a different order", async () => {
    const epoch = new RubyDate(2017, 1, 1);
    const widget = await Widget.create({ created_at: epoch });

    for (const n of sortBy([1, 2, 3, 4, 5], () => kernelRand())) {
      await PaperTrail.Version.createBang({
        created_at: hours(n).since(epoch),
        item: widget,
        event: "update",
        object: toYaml({ id: widget.id, name: `Name ${n}` }),
      });
    }
    expect(await (await Widget.find(widget.id)).versions.count()).toBe(6);

    PaperTrail.config().versionLimit = 3;
    await (await widget.versions.last())!.enforceVersionLimitBang();

    expect(await (await widget.reload()).versions.count()).toBe(4);

    const lastNames: unknown[] = [];
    for (const x of await widget.versions.notCreates()) {
      lastNames.push(((await x.reify()) as Widget).name);
    }
    expect(lastNames).toEqual(["Name 3", "Name 4", "Name 5"]);
  });
});
