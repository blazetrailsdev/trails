import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { RecordInvalid } from "@blazetrails/activerecord";
import {
  days,
  hours,
  minutes,
  seconds,
  weeks,
  type TimeWithZone,
} from "@blazetrails/activesupport";
import { Date as RubyDate, type Time } from "@blazetrails/date";
import { PaperTrail, type VersionRecord } from "@blazetrails/paper-trail";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { objectChangesDeserialized } from "../../lib/version-concern.js";
import { Whatchamajigger, Widget } from "../dummy-app/app/models.js";
import { CustomObjectChangesAdapter } from "../support/custom-object-changes-adapter.js";
import { FFaker } from "../support/ffaker.js";
import { timeCurrent } from "../support/time.js";

type AnyTime = Time | TimeWithZone;

const { Version } = PaperTrail;

describe("Widget", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  beforeEach(async () => {
    await Widget.loadSchema();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#changeset", () => {
    it("has expected values", async () => {
      const widget = await Widget.create({ name: "Henry" });
      const changeset = (await (await widget.versions.last())!.changeset())! as Map<
        string,
        unknown[]
      >;
      expect(changeset.get("name")).toEqual([null, "Henry"]);
      expect(changeset.get("id")).toEqual([null, widget.id]);
      expect(changeset.get("created_at")![0]).toBeNull();
      expect((changeset.get("created_at")![1] as AnyTime).toI()).toBe(widget.created_at!.toI());
      expect(changeset.get("updated_at")![0]).toBeNull();
      expect((changeset.get("updated_at")![1] as AnyTime).toI()).toBe(widget.updated_at!.toI());
    });

    describe("with custom object_changes_adapter", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("calls the adapter's load_changeset method", async () => {
        const widget = await Widget.create({ name: "Henry" });
        const adapter = new CustomObjectChangesAdapter();
        PaperTrail.config().objectChangesAdapter = adapter;
        const last = (await widget.versions.last())!;
        const loadChangeset = vi
          .spyOn(adapter, "loadChangeset")
          .mockReturnValue({ a: "b", c: "d" });
        const changeset = (await (await widget.versions.last())!.changeset()) as unknown as Record<
          string,
          unknown
        >;
        expect(changeset.a).toBe("b");
        expect(changeset.c).toBe("d");
        expect(loadChangeset).toHaveBeenCalledWith(
          expect.toSatisfy((version) => rbEqual(version, last)),
        );
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        const widget = await Widget.create({ name: "Henry" });
        const changeset = await (await widget.versions.last())!.changeset();
        expect(changeset!.get("name")).toEqual([null, "Henry"]);
      });
    });
  });

  describe("#object_changes_deserialized", () => {
    describe("when the serializer raises a Psych::DisallowedClass error", () => {
      it("prints a warning to stderr", async () => {
        vi.spyOn(PaperTrail.serializer, "load").mockImplementation(() => {
          throw new YAML.Exception("kaboom");
        });
        const widget = await Widget.create({ name: "Henry" });
        const ver = (await widget.versions.last())!;
        await expect(() => objectChangesDeserialized.call(ver as never)).toOutput(
          /kaboom/,
          "stderr",
        );
      });
    });
  });

  describe("with a new record", () => {
    it("not have any previous versions", async () => {
      expect(await new Widget().versions).toEqual([]);
    });

    it("be live", () => {
      expect(new Widget().paperTrail.isLive()).toBe(true);
    });
  });

  describe("with a persisted record", () => {
    it("have one previous version", async () => {
      const widget = await Widget.create({ name: "Henry", created_at: days(1).ago() });
      expect(await widget.versions.length()).toBe(1);
    });

    it("be nil in its previous version", async () => {
      const widget = await Widget.create({ name: "Henry" });
      expect((await widget.versions.first())!.object).toBeNull();
      expect(await (await widget.versions.first())!.reify()).toBeNull();
    });

    it("record the correct event", async () => {
      const widget = await Widget.create({ name: "Henry" });
      expect((await widget.versions.first())!.event).toMatch(/create/i);
    });

    it("be live", async () => {
      const widget = await Widget.create({ name: "Henry" });
      expect(widget.paperTrail.isLive()).toBe(true);
    });

    it("use the widget `updated_at` as the version's `created_at`", async () => {
      const widget = await Widget.create({ name: "Henry" });
      expect(((await widget.versions.first())!.created_at as AnyTime).toI()).toBe(
        widget.updated_at!.toI(),
      );
    });

    describe("when updated without any changes", () => {
      it("to have two previous versions", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.touch();
        expect(await widget.versions.length()).toBe(2);
      });
    });

    describe("when updated with changes", () => {
      it("have three previous versions", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        expect(await widget.versions.length()).toBe(2);
      });

      it("be available in its previous version", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        expect(widget.name).toBe("Harry");
        expect((await widget.versions.last())!.object).not.toBeNull();
        const reifiedWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(reifiedWidget.name).toBe("Henry");
        expect(widget.name).toBe("Harry");
      });

      it("have the same ID in its previous version", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        expect(((await (await widget.versions.last())!.reify()) as Widget).id).toBe(widget.id);
      });

      it("record the correct event", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        expect((await widget.versions.last())!.event).toMatch(/update/i);
      });

      it("have versions that are not live", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        const reified: Widget[] = [];
        for (const version of await widget.versions) {
          const v = (await version.reify()) as Widget | null;
          if (v != null) reified.push(v);
        }
        for (const v of reified) expect(v.paperTrail.isLive()).toBeFalsy();
      });

      it("have stored changes", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        const lastObjChanges = (await widget.versions.last())!.object_changes;
        let actual = Object.fromEntries(
          [
            ...(PaperTrail.serializer.load(lastObjChanges as string) as Map<string, unknown>),
          ].filter(([k]) => k !== "updated_at"),
        );
        expect(actual).toEqual({ name: ["Henry", "Harry"] });
        actual = Object.fromEntries(
          Object.entries((await (await widget.versions.last())!.changeset())!.toHash()).filter(
            ([k]) => k !== "updated_at",
          ),
        );
        expect(actual).toEqual({ name: ["Henry", "Harry"] });
      });

      it("return changes with indifferent access", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        expect(
          (await (await widget.versions.last())!.changeset())!.get(Symbol.for("name")),
        ).toEqual(["Henry", "Harry"]);
        expect((await (await widget.versions.last())!.changeset())!.get("name")).toEqual([
          "Henry",
          "Harry",
        ]);
      });
    });

    describe("when updated, and has one associated object", () => {
      it("not copy the has_one association by default when reifying", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        const wotsit = await widget.createWotsit({ name: "John" });
        const reifiedWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(await reifiedWidget.wotsit).toEqualRuby(wotsit);
        expect(await (await widget.reload()).wotsit).toEqualRuby(wotsit);
      });
    });

    describe("when updated, and has many associated objects", () => {
      it("copy the has_many associations when reifying", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.fluxors.create({ name: "f-zero" });
        await widget.fluxors.create({ name: "f-one" });
        const reifiedWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(await reifiedWidget.fluxors.length()).toBe(await widget.fluxors.length());
        expect(await reifiedWidget.fluxors).toContainExactly(...(await widget.fluxors));
        expect(await reifiedWidget.versions.length()).toBe(await widget.versions.length());
        expect(await reifiedWidget.versions).toContainExactly(...(await widget.versions));
      });
    });

    describe("when updated, and has many associated polymorphic objects", () => {
      it("copy the has_many associations when reifying", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.whatchamajiggers.create({ name: "f-zero" });
        await widget.whatchamajiggers.create({ name: "f-zero" });
        const reifiedWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(await reifiedWidget.whatchamajiggers.length()).toBe(
          await widget.whatchamajiggers.length(),
        );
        expect(await reifiedWidget.whatchamajiggers).toContainExactly(
          ...(await widget.whatchamajiggers),
        );
        expect(await reifiedWidget.versions.length()).toBe(await widget.versions.length());
        expect(await reifiedWidget.versions).toContainExactly(...(await widget.versions));
      });
    });

    describe("when updated, polymorphic objects by themselves", () => {
      it("not fail with a nil pointer on the polymorphic association", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await Whatchamajigger.loadSchema();
        const whatchamajigger = new Whatchamajigger({ name: "f-zero" });
        await expect(whatchamajigger.saveBang()).resolves.not.toThrow();
      });
    });

    describe("when updated, and then destroyed", () => {
      it("record the correct event", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.destroy();
        expect((await Version.last())!.event).toMatch(/destroy/i);
      });

      it("have three previous versions", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.destroy();
        expect(await Version.withItemKeys("Widget", widget.id).length()).toBe(3);
      });

      it("returns the expected attributes for the reified widget", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.destroy();
        const reifiedWidget = (await (await Version.last())!.reify()) as Widget;
        expect(reifiedWidget.id).toBe(widget.id);
        const expected = widget.attributes;
        const actual = reifiedWidget.attributes;
        expect(expected.id).toEqual(actual.id);
        expect(expected.name).toEqual(actual.name);
        expect(expected.a_text).toEqual(actual.a_text);
        expect(expected.an_integer).toEqual(actual.an_integer);
        expect(expected.a_float).toEqual(actual.a_float);
        expect(expected.a_decimal).toEqual(actual.a_decimal);
        expect(expected.a_datetime).toEqual(actual.a_datetime);
        expect(expected.a_time).toEqual(actual.a_time);
        expect(expected.a_date).toEqual(actual.a_date);
        expect(expected.a_boolean).toEqual(actual.a_boolean);
        expect(expected.type).toEqual(actual.type);

        expect((expected.created_at as AnyTime).toI()).toBe((actual.created_at as AnyTime).toI());
        expect((expected.updated_at as AnyTime).toI()).toBe((actual.updated_at as AnyTime).toI());
      });

      it("be re-creatable from its previous version", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.destroy();
        const reifiedWidget = (await (await Version.last())!.reify()) as Widget;
        expect(await reifiedWidget.save()).toBeTruthy();
      });

      it("restore its associations on its previous version", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.fluxors.create({ name: "flux" });
        await widget.destroy();
        const reifiedWidget = (await (await Version.last())!.reify()) as Widget;
        await reifiedWidget.save();
        expect(await reifiedWidget.fluxors.length()).toBe(1);
      });

      it("have nil item for last version", async () => {
        const widget = await Widget.create({ name: "Henry" });
        await widget.update({ name: "Harry" });
        await widget.destroy();
        expect(await (await widget.versions.first())!.item).not.toBe(widget);
        expect(await (await widget.versions.last())!.item).not.toBe(widget);
        expect(await (await widget.versions.last())!.item).toBeNull();
      });
    });
  });

  describe("with a record's papertrail", () => {
    let d0: RubyDate;
    let t0: TimeWithZone;
    let widget: Widget;
    let previousWidget: Widget;

    beforeEach(async () => {
      d0 = new RubyDate(2009, 5, 29);
      t0 = timeCurrent();
      widget = await Widget.create({
        name: "Warble",
        a_text: "The quick brown fox",
        an_integer: 42,
        a_float: 153.01,
        a_decimal: 2.71828,
        a_datetime: t0,
        a_time: t0,
        a_date: d0,
        a_boolean: true,
      });
      await widget.update({
        name: null,
        a_text: null,
        an_integer: null,
        a_float: null,
        a_decimal: null,
        a_datetime: null,
        a_time: null,
        a_date: null,
        a_boolean: false,
      });
      previousWidget = (await (await widget.versions.last())!.reify()) as Widget;
    });

    it("handle strings", () => {
      expect(previousWidget.name).toBe("Warble");
    });

    it("handle text", () => {
      expect(previousWidget.a_text).toBe("The quick brown fox");
    });

    it("handle integers", () => {
      expect(previousWidget.an_integer).toBe(42);
    });

    it("handle floats", () => {
      expect(previousWidget.a_float).toBeWithinDelta(153.01, 0.001);
    });

    it("handle decimals", () => {
      expect(Number(previousWidget.a_decimal)).toBeWithinDelta(2.7183, 0.0001);
    });

    it("handle datetimes", () => {
      expect(previousWidget.a_datetime!.toTime().utc().toI()).toBe(t0.toTime().utc().toI());
    });

    it("handle times (time only, no date)", () => {
      const format = (t: unknown) => (t as AnyTime).utc().strftime("%H:%M:%S");
      expect(format(previousWidget.a_time)).toBe(format(t0));
    });

    it("handle dates", () => {
      expect(previousWidget.a_date).toEqualRuby(d0);
    });

    it("handle booleans", () => {
      expect(previousWidget.a_boolean).toBeTruthy();
    });

    describe("when a column has been removed from the record's schema", () => {
      let lastVersion: VersionRecord;

      beforeEach(async () => {
        lastVersion = (await widget.versions.last())!;
      });

      it("reify previous version", async () => {
        expect(await lastVersion.reify()).toBeInstanceOf(Widget);
      });

      it("restore all forward-compatible attributes", async () => {
        const reified = (await lastVersion.reify()) as Widget;
        expect(reified.name).toBe("Warble");
        expect(reified.a_text).toBe("The quick brown fox");
        expect(reified.an_integer).toBe(42);
        expect(reified.a_float).toBeWithinDelta(153.01, 0.001);
        expect(Number(reified.a_decimal)).toBeWithinDelta(2.7183, 0.0001);
        expect(reified.a_datetime!.toTime().utc().toI()).toBe(t0.toTime().utc().toI());
        const format = (t: unknown) => (t as AnyTime).utc().strftime("%H:%M:%S");
        expect(format(reified.a_time)).toBe(format(t0));
        expect(reified.a_date).toEqualRuby(d0);
        expect(reified.a_boolean).toBeTruthy();
      });
    });
  });

  describe("with a record", () => {
    describe("with PaperTrail globally disabled, when updated", () => {
      afterEach(() => {
        PaperTrail.enabled = true;
      });

      it("not add to its trail", async () => {
        const widget = await Widget.create({ name: "Zaphod" });
        PaperTrail.enabled = false;
        const count = await widget.versions.length();
        await widget.update({ name: "Beeblebrox" });
        expect(await widget.versions.length()).toBe(count);
      });
    });

    describe("with its paper trail turned off, when updated", () => {
      afterEach(() => {
        PaperTrail.request().enableModel(Widget);
      });

      it("not add to its trail", async () => {
        const widget = await Widget.create({ name: "Zaphod" });
        PaperTrail.request().disableModel(Widget);
        const count = await widget.versions.length();
        await widget.update({ name: "Beeblebrox" });
        expect(await widget.versions.length()).toBe(count);
      });

      it("add to its trail", async () => {
        const widget = await Widget.create({ name: "Zaphod" });
        PaperTrail.request().disableModel(Widget);
        const count = await widget.versions.length();
        await widget.update({ name: "Beeblebrox" });
        PaperTrail.request().enableModel(Widget);
        await widget.update({ name: "Ford" });
        expect(await widget.versions.length()).toBe(count + 1);
      });
    });
  });

  describe("with somebody making changes", () => {
    describe("when a record is created", () => {
      it("tracks who made the change", async () => {
        const widget = new Widget({ name: "Fidget" });
        PaperTrail.request().whodunnit = "Alice";
        await widget.save();
        const version = (await widget.versions.last())!;
        expect(version.whodunnit).toBe("Alice");
        expect(await version.paperTrailOriginator()).toBeNull();
        expect(version.terminator()).toBe("Alice");
        expect(await widget.paperTrail.originator()).toBe("Alice");
      });
    });

    describe("when created, then updated", () => {
      it("tracks who made the change", async () => {
        const widget = new Widget({ name: "Fidget" });
        PaperTrail.request().whodunnit = "Alice";
        await widget.save();
        PaperTrail.request().whodunnit = "Bob";
        await widget.update({ name: "Rivet" });
        const version = (await widget.versions.last())!;
        expect(version.whodunnit).toBe("Bob");
        expect(await version.paperTrailOriginator()).toBe("Alice");
        expect(version.terminator()).toBe("Bob");
        expect(await widget.paperTrail.originator()).toBe("Bob");
      });
    });

    describe("when created, updated, and destroyed", () => {
      it("tracks who made the change", async () => {
        const widget = new Widget({ name: "Fidget" });
        PaperTrail.request().whodunnit = "Alice";
        await widget.save();
        PaperTrail.request().whodunnit = "Bob";
        await widget.update({ name: "Rivet" });
        PaperTrail.request().whodunnit = "Charlie";
        await widget.destroy();
        const version = (await Version.last())!;
        expect(version.whodunnit).toBe("Charlie");
        expect(await version.paperTrailOriginator()).toBe("Bob");
        expect(version.terminator()).toBe("Charlie");
        expect(await widget.paperTrail.originator()).toBe("Charlie");
      });
    });
  });

  describe("with an item with versions", () => {
    describe("when the versions were created over time", () => {
      let widget: Widget;
      let t0: TimeWithZone;
      let t1: TimeWithZone;
      let t2: TimeWithZone;

      beforeEach(async () => {
        widget = await Widget.create({ name: "Widget" });
        await widget.update({ name: "Fidget" });
        await widget.update({ name: "Digit" });
        t0 = days(2).ago() as TimeWithZone;
        await (await widget.versions[0])!.update({ created_at: t0 });
        t1 = days(1).ago() as TimeWithZone;
        await (await widget.versions[1])!.update({ created_at: t1 });
        t2 = hours(1).ago() as TimeWithZone;
        await (await widget.versions[2])!.update({ created_at: t2 });
        await widget.updateAttribute("updated_at", t2);
      });

      it("return nil for version_at before it was created", async () => {
        expect(await widget.paperTrail.versionAt(t0.minus(1))).toBeNull();
      });

      it("return how it looked when created for version_at its creation", async () => {
        expect(((await widget.paperTrail.versionAt(t0)) as Widget).name).toBe("Widget");
      });

      it("return how it looked before its first update", async () => {
        expect(((await widget.paperTrail.versionAt(t1.minus(1))) as Widget).name).toBe("Widget");
      });

      it("return how it looked after its first update", async () => {
        expect(((await widget.paperTrail.versionAt(t1)) as Widget).name).toBe("Fidget");
      });

      it("return how it looked before its second update", async () => {
        expect(((await widget.paperTrail.versionAt(t2.minus(1))) as Widget).name).toBe("Fidget");
      });

      it("return how it looked after its second update", async () => {
        expect(((await widget.paperTrail.versionAt(t2)) as Widget).name).toBe("Digit");
      });

      it("return the current object for version_at after latest update", async () => {
        expect(((await widget.paperTrail.versionAt(days(1).fromNow())) as Widget).name).toBe(
          "Digit",
        );
      });

      it("still return a widget when appropriate, when passing timestamp as string", async () => {
        expect(
          ((await widget.paperTrail.versionAt(t0.plus(seconds(1)).toString())) as Widget).name,
        ).toBe("Widget");
        expect(
          ((await widget.paperTrail.versionAt(t1.plus(seconds(1)).toString())) as Widget).name,
        ).toBe("Fidget");
        expect(
          ((await widget.paperTrail.versionAt(t2.plus(seconds(1)).toString())) as Widget).name,
        ).toBe("Digit");
      });
    });

    describe(".versions_between", () => {
      it("return versions in the time period", async () => {
        const widget = await Widget.create({ name: "Widget" });
        await widget.update({ name: "Fidget" });
        await widget.update({ name: "Digit" });
        await (await widget.versions[0])!.update({ created_at: days(30).ago() });
        await (await widget.versions[1])!.update({ created_at: days(15).ago() });
        await (await widget.versions[2])!.update({ created_at: days(1).ago() });
        await widget.updateAttribute("updated_at", days(1).ago());
        expect(
          (await widget.paperTrail.versionsBetween(days(20).ago(), days(10).ago())).map(
            (version) => (version as Widget).name,
          ),
        ).toEqual(["Fidget"]);
        expect(
          (await widget.paperTrail.versionsBetween(days(45).ago(), days(10).ago())).map(
            (version) => (version as Widget).name,
          ),
        ).toEqual(["Widget", "Fidget"]);
        expect(
          (await widget.paperTrail.versionsBetween(days(16).ago(), minutes(1).ago())).map(
            (version) => (version as Widget).name,
          ),
        ).toEqual(["Fidget", "Digit", "Digit"]);
        expect(
          (await widget.paperTrail.versionsBetween(days(60).ago(), days(45).ago())).map(
            (version) => (version as Widget).name,
          ),
        ).toEqual([]);
      });
    });

    describe("with the first version", () => {
      let widget: Widget;
      let version: VersionRecord;

      beforeEach(async () => {
        const widget = await Widget.create({ name: "Widget" });
        await widget.update({ name: "Fidget" });
        await widget.update({ name: "Digit" });
      });

      beforeEach(async () => {
        widget = await Widget.create({ name: "Widget" });
        version = (await widget.versions.last())!;
      });

      it("have a nil previous version", async () => {
        expect(await version.previous()).toBeNull();
      });

      it("return the next version", async () => {
        expect(await version.next()).toEqualRuby((await widget.versions[1]) ?? null);
      });

      it("return the correct index", async () => {
        expect(await version.index()).toBe(0);
      });
    });

    describe("with the last version", () => {
      let widget: Widget;
      let version: VersionRecord;

      beforeEach(async () => {
        widget = await Widget.create({ name: "Widget" });
        await widget.update({ name: "Fidget" });
        await widget.update({ name: "Digit" });
        version = (await widget.versions.last())!;
      });

      it("return the previous version", async () => {
        expect(await version.previous()).toEqualRuby(
          await widget.versions[(await widget.versions.length()) - 2],
        );
      });

      it("have a nil next version", async () => {
        expect(await version.next()).toBeNull();
      });

      it("return the correct index", async () => {
        expect(await version.index()).toBe((await widget.versions.length()) - 1);
      });
    });
  });

  describe("with a reified item", () => {
    it("know which version it came from, and return its previous self", async () => {
      let widget = await Widget.create({ name: "Bob" });
      for (const name of ["Tom", "Dick", "Jane"]) await widget.update({ name });
      const version = (await widget.versions.last())!;
      widget = (await version.reify()) as Widget;
      expect(widget.version).toEqualRuby(version);
      expect(await widget.paperTrail.previousVersion()).toEqualRuby(
        await (await widget.versions.toArray()).at(-2)!.reify(),
      );
    });
  });

  describe("#next_version", () => {
    describe("with a reified item", () => {
      it("returns the object (not a Version) as it became next", async () => {
        const widget = await Widget.create({ name: "Bob" });
        for (const name of ["Tom", "Dick", "Jane"]) await widget.update({ name });
        const versions = await widget.versions.toArray();
        const secondWidget = (await versions[1].reify()) as Widget;
        const lastWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(((await secondWidget.paperTrail.nextVersion()) as Widget).name).toBe(
          ((await versions[2].reify()) as Widget).name,
        );
        expect(widget.name).toBe(((await lastWidget.paperTrail.nextVersion()) as Widget).name);
      });
    });

    describe("with a non-reified item", () => {
      it("always returns nil because cannot ever have a next version", async () => {
        const widget = new Widget();
        expect(await widget.paperTrail.nextVersion()).toBeNull();
        await widget.save();
        for (const name of ["Tom", "Dick", "Jane"]) await widget.update({ name });
        expect(await widget.paperTrail.nextVersion()).toBeNull();
      });
    });
  });

  describe("#previous_version", () => {
    describe("with a reified item", () => {
      it("returns the object (not a Version) as it was most recently", async () => {
        const widget = await Widget.create({ name: "Bob" });
        for (const name of ["Tom", "Dick", "Jane"]) await widget.update({ name });
        const versions = await widget.versions.toArray();
        const secondWidget = (await versions[1].reify()) as Widget;
        const lastWidget = (await (await widget.versions.last())!.reify()) as Widget;
        expect(await secondWidget.paperTrail.previousVersion()).toBeNull();
        expect(((await lastWidget.paperTrail.previousVersion()) as Widget).name).toBe(
          ((await versions.at(-2)!.reify()) as Widget).name,
        );
      });
    });

    describe("with a non-reified item", () => {
      it("returns the object (not a Version) as it was most recently", async () => {
        const widget = new Widget();
        expect(await widget.paperTrail.previousVersion()).toBeNull();
        await widget.save();
        for (const name of ["Tom", "Dick", "Jane"]) await widget.update({ name });
        expect(((await widget.paperTrail.previousVersion()) as Widget).name).toBe(
          ((await (await widget.versions.last())!.reify()) as Widget).name,
        );
      });
    });
  });

  describe("with an unsaved record", () => {
    it("not have a version created on destroy", async () => {
      const widget = new Widget();
      await widget.destroy();
      expect(await widget.versions.isEmpty()).toBe(true);
    });
  });

  describe("when measuring the memory allocation of", () => {
    describe("#build_version_on_create", () => {
      // PERMANENT-SKIP: docs/porting/runtime-facts.md § "Runtime facts Node does not expose"
      it.skip("is frugal enough", () => {});
    });

    describe("#build_version_on_update", () => {
      // PERMANENT-SKIP: docs/porting/runtime-facts.md § "Runtime facts Node does not expose"
      it.skip("is frugal enough", () => {});
    });
  });

  describe("`be_versioned` matcher", () => {
    it("is expected to be_versioned", () => {
      expect(new Widget()).beVersioned();
    });
  });

  describe("`have_a_version_with` matcher", { meta: { versioning: true } }, () => {
    let widget: Widget;

    beforeEach(async () => {
      widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
      await widget.updateBang({ name: "Leonard", an_integer: 1 });
      await widget.updateBang({ name: "Tom" });
      await widget.updateBang({ name: "Bob" });
    });

    it("is possible to do assertions on version attributes", async () => {
      await expect(widget).haveAVersionWith({ name: "Leonard", an_integer: 1 });
      await expect(widget).haveAVersionWith({ an_integer: 1 });
      await expect(widget).haveAVersionWith({ name: "Tom" });
    });
  });

  describe("versioning option", () => {
    describe("when enabled", { meta: { versioning: true } }, () => {
      it("enables versioning", async () => {
        const widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
        expect(await widget.versions.size()).toBe(1);
      });
    });

    describe("when disabled", { meta: { versioning: false } }, () => {
      it("does not enable versioning", async () => {
        const widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
        expect(await widget.versions.size()).toBe(0);
      });
    });
  });

  describe("Callbacks", { meta: { versioning: true } }, () => {
    const createWidget = () => Widget.createBang({ name: "Bob", an_integer: 1 });

    describe("before_save", () => {
      it("resets value for timestamp attrs for update so that value gets updated properly", async () => {
        const widget = await createWidget();
        await widget.updateBang({ name: "Foobar" });
        const w = (await (await widget.versions.last())!.reify()) as Widget;
        await expect(() => w.saveBang()).toChange(() => w.updated_at);
      });
    });

    describe("after_create", () => {
      it("corresponding version uses the widget's `updated_at`", async () => {
        const widget = await Widget.createBang({ name: "Foobar", created_at: weeks(1).ago() });
        expect(((await widget.versions.last())!.created_at as AnyTime).toI()).toBe(
          widget.updated_at!.toI(),
        );
      });
    });

    describe("after_update", () => {
      let widget: Widget;

      beforeEach(async () => {
        widget = await createWidget();
        await widget.updateBang({ name: "Foobar", updated_at: weeks(1).fromNow() });
      });

      it("clears the `versions_association_name` virtual attribute", async () => {
        const w = (await (await widget.versions.last())!.reify()) as Widget;
        expect(w.paperTrail.isLive()).toBeFalsy();
        await w.saveBang();
        expect(w.paperTrail.isLive()).toBeTruthy();
      });

      it("corresponding version uses the widget updated_at", async () => {
        expect(((await widget.versions.last())!.created_at as AnyTime).toI()).toBe(
          widget.updated_at!.toI(),
        );
      });
    });

    describe("after_destroy", () => {
      it("creates a version for that event", async () => {
        const widget = await createWidget();
        await expect(() => widget.destroy()).toChange(() => widget.versions.count(), { by: 1 });
      });

      it("assigns the version into the `versions_association_name`", async () => {
        const widget = await createWidget();
        expect(widget.version).toBeNull();
        await widget.destroy();
        expect(widget.version).not.toBeNull();
        expect(widget.version).toEqualRuby((await widget.versions.last())!);
      });
    });

    describe("after_rollback", () => {
      const rolledBackName = "Big Moo";
      let widget: Widget;

      beforeEach(async () => {
        widget = await createWidget();
        try {
          await widget.transaction(async () => {
            await widget.updateBang({ name: rolledBackName });
            await widget.updateBang({ name: Widget.EXCLUDED_NAME });
          });
        } catch (error) {
          if (!(error instanceof RecordInvalid)) throw error;
          await widget.reload();
          widget.name = null;
          await widget.save();
        }
      });

      it("does not create an event for changes that did not happen", async () => {
        for (const version of await widget.versions) {
          const changeset = (await version.changeset())!;
          expect(changeset.fetch("name", [])).not.toContain(rolledBackName);
        }
      });

      it("has not yet loaded the assocation", () => {
        expect(widget.versions.isLoaded).toBeFalsy();
      });
    });
  });

  describe("Association", { meta: { versioning: true } }, () => {
    describe("sort order", () => {
      it("sorts by the timestamp order from the `VersionConcern`", async () => {
        const widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
        expect(widget.versions.toSql()).toBe(
          widget.versions.reorder(Version.timestampSortOrder()).toSql(),
        );
      });
    });
  });

  describe("#create", { meta: { versioning: true } }, () => {
    it("creates a version record", async () => {
      const wordget = await Widget.create();
      expect(await wordget.versions.length()).toBe(1);
    });
  });

  describe("#destroy", { meta: { versioning: true } }, () => {
    it("creates a version record", async () => {
      const widget = await Widget.create();
      expect(await widget.versions.length()).toBe(1);
      await widget.destroy();
      const versionsForWidget = Version.withItemKeys("Widget", widget.id);
      expect(await versionsForWidget.length()).toBe(2);
    });

    it("can have multiple destruction records", async () => {
      const versions = (widget: Widget) => Version.withItemKeys("Widget", widget.id);
      let widget = await Widget.create();
      expect(await widget.versions.length()).toBe(1);
      await widget.destroy();
      expect(await versions(widget).length()).toBe(2);
      widget = (await (widget.version as VersionRecord).reify()) as Widget;
      await widget.save();
      expect(await versions(widget).length()).toBe(3);
      await widget.destroy();
      expect(await versions(widget).length()).toBe(4);
      expect(await versions(widget).where({ event: "destroy" }).length()).toBe(2);
    });
  });

  describe("#paper_trail.originator", { meta: { versioning: true } }, () => {
    let widget: Widget;

    describe("return value", () => {
      let origName: string;
      let newName: string;

      beforeEach(async () => {
        origName = FFaker.Name.name();
        newName = FFaker.Name.name();
        PaperTrail.request().whodunnit = origName;
        widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
      });

      it("returns the originator for the model at a given state", async () => {
        expect(widget.paperTrail.isLive()).toBeTruthy();
        expect(await widget.paperTrail.originator()).toBe(origName);
        await PaperTrail.request({ whodunnit: newName }, () =>
          widget.update({ name: "Elizabeth" }),
        );
        expect(await widget.paperTrail.originator()).toBe(newName);
      });

      it("returns the appropriate originator", async () => {
        await widget.update({ name: "Andy" });
        PaperTrail.request().whodunnit = newName;
        await widget.update({ name: "Elizabeth" });
        const reifiedWidget = (await (await widget.versions)[1].reify()) as Widget;
        expect(await reifiedWidget.paperTrail.originator()).toBe(origName);
        expect(reifiedWidget.isNewRecord()).toBeFalsy();
      });

      it("can create a new instance with options[:dup]", async () => {
        await widget.update({ name: "Andy" });
        PaperTrail.request().whodunnit = newName;
        await widget.update({ name: "Elizabeth" });
        const reifiedWidget = (await (await widget.versions)[1].reify({ dup: true })) as Widget;
        expect(await reifiedWidget.paperTrail.originator()).toBe(origName);
        expect(reifiedWidget.isNewRecord()).toBeTruthy();
      });
    });
  });

  describe("#version_at", { meta: { versioning: true } }, () => {
    describe("when Timestamp argument is AFTER object has been destroyed", () => {
      it("returns nil", async () => {
        const widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
        await widget.updateAttribute("name", "foobar");
        await widget.destroy();
        expect(await widget.paperTrail.versionAt(timeCurrent())).toBeNull();
      });
    });
  });

  describe("touch", { meta: { versioning: true } }, () => {
    let widget: Widget;

    beforeEach(async () => {
      widget = await Widget.createBang({ name: "Bob", an_integer: 1 });
    });

    it("creates a version", async () => {
      await expect(() => widget.touch()).toChange(() => widget.versions.count(), { by: 1 });
    });

    describe("when request is disabled", () => {
      it("does not create a version", async () => {
        await PaperTrail.request({ enabled: false }, async () => {
          await expect(() => widget.touch()).not.toChange(() => widget.versions.count());
        });
      });
    });
  });

  describe(".paper_trail.update_columns", { meta: { versioning: true } }, () => {
    it("creates a version record", async () => {
      const widget = await Widget.create();
      expect(await widget.versions.count()).toBe(1);
      await widget.paperTrail.updateColumns({ name: "Bugle" });
      expect(await widget.versions.count()).toBe(2);
      expect((await widget.versions.last())!.event).toBe("update");
      expect((await (await widget.versions.last())!.changeset())!.get("name")).toEqual([
        null,
        "Bugle",
      ]);
    });

    it("uses current time for the version created_at", async () => {
      const widget = await Widget.create({ updated_at: "2015-01-01 15:00" });
      await widget.paperTrail.updateColumns({ name: "Bugle" });
      const version = (await widget.versions.where({ event: "update" }).last())!;
      expect((version.created_at as AnyTime).toF()).toBeWithinDelta(Date.now() / 1000, 5.0);
    });
  });

  describe("#update", { meta: { versioning: true } }, () => {
    it("creates a version record", async () => {
      const widget = await Widget.create();
      expect(await widget.versions.length()).toBe(1);
      await widget.update({ name: "Bugle" });
      expect(await widget.versions.length()).toBe(2);
    });
  });
});
