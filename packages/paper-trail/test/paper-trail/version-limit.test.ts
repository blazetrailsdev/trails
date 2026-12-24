import { afterEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { toYaml } from "@blazetrails/ruby-compat/yaml";
import { Animal, Dog, LimitedBicycle, Widget } from "../dummy-app/app/models.js";
import { timeZoneLocal } from "../support/time.js";
import { hours } from "@blazetrails/activesupport";

const versionsCount = async (klass: typeof Widget | typeof Dog, id: unknown) =>
  ((await klass.find(id)) as unknown as Widget).versions.count();

describe("Cleaner", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  afterEach(() => {
    PaperTrail.config().versionLimit = null;
  });

  it("cleans up old versions with limit specified in model", async () => {
    PaperTrail.config().versionLimit = 10;

    const bike = await LimitedBicycle.create({ name: "Bike" });

    for (let i = 0; i < 15; i += 1) await bike.update({ name: `Name ${i}` });
    expect(await versionsCount(LimitedBicycle as never, bike.id)).toBe(4);
  });

  it("cleans up old versions with limit specified on base class", async () => {
    PaperTrail.config().versionLimit = 10;

    Animal.paperTrailOptions!.limit = 5;
    const { limit: _limit, ...withoutLimit } = Animal.paperTrailOptions!;
    Dog.paperTrailOptions = withoutLimit;

    const dog = await Dog.create({ name: "Fluffy" });

    for (let i = 0; i < 15; i += 1) await dog.update({ name: `Name ${i}` });
    expect(await versionsCount(Dog, dog.id)).toBe(6);
  });

  it("cleans up old versions", async () => {
    PaperTrail.config().versionLimit = 10;
    const widget = await Widget.create();

    for (let i = 0; i < 100; i += 1) {
      await widget.update({ name: `Name ${i}` });
      expect(await versionsCount(Widget, widget.id)).toBeLessThanOrEqual(11);
    }
  });

  it("deletes oldest versions, when the database returns them in a different order", async () => {
    const epoch = timeZoneLocal(2017, 1, 1);
    const widget = await Widget.create({ created_at: epoch });

    for (const n of [3, 5, 1, 4, 2]) {
      await PaperTrail.Version.createBang({
        created_at: epoch.plus(hours(n)),
        item: widget,
        event: "update",
        object: toYaml({ id: widget.id, name: `Name ${n}` }),
      });
    }
    expect(await versionsCount(Widget, widget.id)).toBe(6);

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
