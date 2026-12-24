import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Fruit, Vegetable, Widget } from "../dummy-app/app/models.js";
import { isPostgres } from "../dummy-app/config/database.js";
import { CustomObjectChangesAdapter } from "../support/custom-object-changes-adapter.js";
import { FFaker } from "../support/ffaker.js";
import { activeRecordEncryption } from "../support/shared-examples/active-record-encryption.js";
import { queries } from "../support/shared-examples/queries.js";

const { Version } = PaperTrail;

describe("Version", () => {
  useTransactionalFixtures();

  beforeEach(async () => {
    await Version.loadSchema();
  });

  describe("#object_changes", { meta: { versioning: true } }, () => {
    const widget = () => Widget.createBang({ name: "Dashboard" });
    const value = async () => (await (await widget()).versions.last())!.object_changes;

    describe("when serializer is YAML", () => {
      it("expect(PaperTrail.serializer).to be PaperTrail::Serializers::YAML", () => {
        expect(PaperTrail.serializer).toBe(PaperTrail.Serializers.YAML);
      });

      it("store out as a plain hash", async () => {
        expect(await value()).not.toContain("HashWithIndifferentAccess");
      });
    });

    describe("with object_changes_adapter", () => {
      afterEach(() => {
        PaperTrail.config().objectChangesAdapter = null;
      });

      it("creates a version with custom changes", async () => {
        const adapter = new CustomObjectChangesAdapter();
        PaperTrail.config().objectChangesAdapter = adapter;
        const customChangesValue = [["name", null, "Dashboard"]];
        const diff = vi.spyOn(adapter, "diff").mockReturnValue(customChangesValue);
        const yaml = (await (await widget()).versions.last())!.object_changes;
        expect(YAML.load(yaml as string)).toEqual(customChangesValue);
        expect(diff).toHaveBeenCalledWith(expect.objectContaining({ name: [null, "Dashboard"] }));
      });

      it("defaults to the original behavior", async () => {
        const adapter = new (class {})();
        PaperTrail.config().objectChangesAdapter = adapter;
        expect((await (await widget()).versions.last())!.object_changes).toStartWith("---");
      });
    });

    describe("when serializer is JSON", () => {
      beforeEach(() => {
        PaperTrail.serializer = PaperTrail.Serializers.JSON;
      });

      afterEach(() => {
        PaperTrail.serializer = PaperTrail.Serializers.YAML;
      });

      it("store out as a plain hash", async () => {
        expect(await value()).not.toContain("HashWithIndifferentAccess");
      });
    });
  });

  describe("#paper_trail_originator", () => {
    describe("with no previous versions", () => {
      it("returns nil", async () => {
        expect(await new Version().paperTrailOriginator()).toBeNull();
      });
    });

    describe("with previous version", { meta: { versioning: true } }, () => {
      it("returns name of whodunnit", async () => {
        const name = FFaker.Name.name();
        const widget = await Widget.createBang({ name: FFaker.Name.name() });
        await (await widget.versions.first())!.updateBang({ whodunnit: name });
        await widget.updateBang({ name: FFaker.Name.firstName() });
        expect(await (await widget.versions.last())!.paperTrailOriginator()).toBe(name);
      });
    });
  });

  describe("#previous", () => {
    describe("with no previous versions", () => {
      it("returns nil", async () => {
        expect(await new Version().previous()).toBeNull();
      });
    });

    describe("with previous version", { meta: { versioning: true } }, () => {
      it("returns a PaperTrail::Version", async () => {
        const name = FFaker.Name.name();
        const widget = await Widget.createBang({ name: FFaker.Name.name() });
        await (await widget.versions.first())!.updateBang({ whodunnit: name });
        await widget.updateBang({ name: FFaker.Name.firstName() });
        expect(await (await widget.versions.last())!.previous()).toBeExactInstanceOf(Version);
      });
    });
  });

  describe("#terminator", () => {
    it("is an alias for the `whodunnit` attribute", () => {
      const attributes = { whodunnit: FFaker.Name.firstName() };
      const version = new Version(attributes);
      expect(version.terminator()).toBe(attributes.whodunnit);
    });
  });

  describe("#version_author", () => {
    it("is an alias for the `terminator` method", () => {
      const version = new Version();
      expect(version.versionAuthor).toBe(version.terminator);
    });
  });

  describe("with text columns", { meta: { versioning: true } }, () => {
    queries("text", Widget, "an_integer");
  });

  describe.runIf(isPostgres())("with json columns", { meta: { versioning: true } }, () => {
    queries("json", Fruit, "mass");

    activeRecordEncryption(Fruit);
  });

  describe.runIf(isPostgres())("with jsonb columns", { meta: { versioning: true } }, () => {
    queries("jsonb", Vegetable, "mass");

    activeRecordEncryption(Vegetable);
  });
});
